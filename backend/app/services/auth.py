import json
import os
import secrets
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any
from uuid import uuid4

from fastapi import HTTPException
from postgrest.exceptions import APIError

from app.core.config import get_settings
from app.core.security import (
    WALLET_JWT_AUDIENCE, WALLET_JWT_ISSUER, create_access_token, sign_payload,
    verify_access_token, verify_signed_payload,
)
from app.models.auth import AuthResponse, AuthUser, CurrentUserResponse, WalletIdentity
from app.services.supabase_client import get_supabase_client


GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo"
NAVER_AUTH_URL = "https://nid.naver.com/oauth2.0/authorize"
NAVER_TOKEN_URL = "https://nid.naver.com/oauth2.0/token"
NAVER_USERINFO_URL = "https://openapi.naver.com/v1/nid/me"
STATE_TTL_SECONDS = 10 * 60
ACCESS_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60


class AuthService:
    def __init__(self) -> None:
        self.settings = get_settings()
        self._supabase = None

    @property
    def supabase(self):
        if self._supabase is None:
            self._supabase = get_supabase_client()
        return self._supabase

    def build_google_authorization_url(self, redirect_uri: str) -> str:
        self.settings.validate_google_oauth()
        redirect_uri = self._validate_redirect_uri(redirect_uri)
        frontend_url = urllib.parse.urlsplit(redirect_uri)
        callback_url = urllib.parse.urlunsplit(
            (frontend_url.scheme, frontend_url.netloc, self.settings.google_callback_url, "", "")
        )
        state = self._build_oauth_state(
            redirect_uri,
            self.settings.google_client_secret,
            callback_url=callback_url,
        )
        query = urllib.parse.urlencode(
            {
                "client_id": self.settings.google_client_id,
                "redirect_uri": callback_url,
                "response_type": "code",
                "scope": "openid email profile",
                "access_type": "offline",
                "prompt": "select_account",
                "state": state,
            }
        )
        return f"{GOOGLE_AUTH_URL}?{query}"

    def build_naver_authorization_url(self, redirect_uri: str) -> str:
        self.settings.validate_naver_oauth()
        state = self._build_oauth_state(redirect_uri, self.settings.naver_client_secret)
        query = urllib.parse.urlencode(
            {
                "client_id": self.settings.naver_client_id,
                "redirect_uri": self.settings.naver_callback_url,
                "response_type": "code",
                "state": state,
            }
        )
        return f"{NAVER_AUTH_URL}?{query}"

    def get_google_redirects_from_state(self, state: str) -> tuple[str, str]:
        self.settings.validate_google_oauth()
        payload = self._get_oauth_state_payload(state, self.settings.google_client_secret)
        return (
            self._validate_redirect_uri(str(payload.get("redirect_uri") or "")),
            self._validate_redirect_uri(str(payload.get("callback_url") or "")),
        )

    def get_naver_redirect_uri_from_state(self, state: str) -> str:
        self.settings.validate_naver_oauth()
        return self._get_redirect_uri_from_state(state, self.settings.naver_client_secret)

    def _get_redirect_uri_from_state(self, state: str, secret: str) -> str:
        payload = self._get_oauth_state_payload(state, secret)
        return self._validate_redirect_uri(str(payload.get("redirect_uri") or ""))

    def _get_oauth_state_payload(self, state: str, secret: str) -> dict[str, Any]:
        try:
            payload = verify_signed_payload(state, secret)
        except (ValueError, TypeError) as exc:
            raise HTTPException(status_code=400, detail="Invalid OAuth state") from exc

        issued_at = int(payload.get("iat") or 0)
        if issued_at + STATE_TTL_SECONDS < int(time.time()):
            raise HTTPException(status_code=400, detail="OAuth state expired")

        return payload

    def exchange_google_code(self, code: str, callback_url: str) -> dict[str, Any]:
        self.settings.validate_google_oauth()
        form = urllib.parse.urlencode(
            {
                "client_id": self.settings.google_client_id,
                "client_secret": self.settings.google_client_secret,
                "code": code,
                "grant_type": "authorization_code",
                "redirect_uri": callback_url,
            }
        ).encode("utf-8")
        request = urllib.request.Request(
            GOOGLE_TOKEN_URL,
            data=form,
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            method="POST",
        )
        token_response = self._request_json(request, "Google token exchange failed")
        access_token = token_response.get("access_token")
        if not access_token:
            raise HTTPException(status_code=401, detail="Google access token missing")

        userinfo_request = urllib.request.Request(
            GOOGLE_USERINFO_URL,
            headers={"Authorization": f"Bearer {access_token}"},
            method="GET",
        )
        return self._request_json(userinfo_request, "Google userinfo request failed")

    def exchange_naver_code(self, code: str, state: str) -> dict[str, Any]:
        self.settings.validate_naver_oauth()
        query = urllib.parse.urlencode(
            {
                "grant_type": "authorization_code",
                "client_id": self.settings.naver_client_id,
                "client_secret": self.settings.naver_client_secret,
                "code": code,
                "state": state,
            }
        )
        token_request = urllib.request.Request(
            f"{NAVER_TOKEN_URL}?{query}",
            method="GET",
        )
        token_response = self._request_json(token_request, "Naver token exchange failed")
        access_token = token_response.get("access_token")
        if not access_token:
            raise HTTPException(status_code=401, detail="Naver access token missing")

        userinfo_request = urllib.request.Request(
            NAVER_USERINFO_URL,
            headers={"Authorization": f"Bearer {access_token}"},
            method="GET",
        )
        userinfo = self._request_json(userinfo_request, "Naver userinfo request failed")
        if str(userinfo.get("resultcode") or "") != "00":
            raise HTTPException(status_code=401, detail="Naver account information request failed")
        return dict(userinfo.get("response") or {})

    def google_login(self, google_user: dict[str, Any], ip_address: str | None = None) -> AuthResponse:
        email = str(google_user.get("email") or "").strip().lower()
        google_id = str(google_user.get("id") or google_user.get("sub") or "")
        first_name = google_user.get("given_name")
        last_name = google_user.get("family_name")

        if not email or not google_id:
            raise HTTPException(status_code=401, detail="Google account information is incomplete")

        user = self._find_user_by_email(email)
        if not user:
            try:
                user = self._create_google_user(email, google_id, first_name, last_name, ip_address)
            except HTTPException:
                existing_user = self._find_user_by_email(email)
                if not existing_user:
                    raise
                user = existing_user
        elif not user.get("google_id"):
            self._link_google_account(user["id"], google_id)

        user = self._find_user_by_email(email)
        if not user:
            raise HTTPException(status_code=401, detail="用户不存在")

        payload = {"sub": user["id"], "email": user["email"], "phone": user.get("phone")}
        access_token = create_access_token(
            payload,
            self.settings.auth_jwt_secret,
            ACCESS_TOKEN_TTL_SECONDS,
        )
        return AuthResponse(
            access_token=access_token,
            user=self._build_auth_user(user),
        )

    def naver_login(self, naver_user: dict[str, Any], ip_address: str | None = None) -> AuthResponse:
        email = str(naver_user.get("email") or "").strip().lower()
        naver_id = str(naver_user.get("id") or "")
        first_name = naver_user.get("name") or naver_user.get("nickname")

        if not email or not naver_id:
            raise HTTPException(status_code=401, detail="Naver account information is incomplete")

        user = self._find_user_by_email(email)
        if not user:
            try:
                user = self._create_naver_user(email, naver_id, first_name, ip_address)
            except HTTPException:
                existing_user = self._find_user_by_email(email)
                if not existing_user:
                    raise
                user = existing_user
        elif not user.get("naver_id"):
            self._link_naver_account(user["id"], naver_id)

        user = self._find_user_by_email(email)
        if not user:
            raise HTTPException(status_code=401, detail="用户不存在")

        payload = {"sub": user["id"], "email": user["email"], "phone": user.get("phone")}
        access_token = create_access_token(
            payload,
            self.settings.auth_jwt_secret,
            ACCESS_TOKEN_TTL_SECONDS,
        )
        return AuthResponse(
            access_token=access_token,
            user=self._build_auth_user(user),
        )

    def current_user(self, token: str) -> AuthUser:
        if not token:
            raise HTTPException(status_code=401, detail="Missing access token")
        if not self.settings.auth_jwt_secret:
            raise HTTPException(status_code=500, detail="AUTH_JWT_SECRET or JWT_SECRET is not configured")

        try:
            claims = verify_access_token(token, self.settings.auth_jwt_secret)
        except (ValueError, TypeError):
            try:
                wallet_secret = getattr(self.settings, "wallet_auth_jwt_secret", "")
                wallet_enabled = getattr(self.settings, "wallet_auth_enabled", False)
                if wallet_enabled and len(wallet_secret.encode("utf-8")) >= 32 and wallet_secret != self.settings.auth_jwt_secret:
                    claims = verify_access_token(
                        token, wallet_secret, issuer=WALLET_JWT_ISSUER, audience=WALLET_JWT_AUDIENCE,
                    )
                else:
                    raise ValueError("wallet auth disabled")
            except (ValueError, TypeError):
                try:
                    bch_secret = getattr(self.settings, "bch_auth_jwt_secret", "")
                    if not getattr(self.settings, "bch_identity_enabled", False) or len(bch_secret.encode("utf-8")) < 32:
                        raise ValueError("BCH auth disabled")
                    claims = verify_access_token(
                        token, bch_secret, issuer="stock-screener-bch", audience="stock-screener-bch",
                    )
                except (ValueError, TypeError) as exc:
                    raise HTTPException(status_code=401, detail="Invalid or expired access token") from exc

        user_id = str(claims.get("sub") or "")
        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid access token")

        user = self._find_user_by_id(user_id)
        if not user:
            raise HTTPException(status_code=401, detail="用户不存在")

        return self._build_auth_user(user)

    def current_user_with_wallets(self, token: str) -> CurrentUserResponse:
        user = self.current_user(token)
        wallets = self._find_wallets_for_user(user.id)
        wallets.extend(self._find_bch_wallets_for_user(user.id))
        wallets.sort(key=lambda wallet: (wallet.namespace, wallet.identity_scope, wallet.address))
        return CurrentUserResponse(
            **user.model_dump(), wallets=wallets,
        )

    def _find_wallets_for_user(self, user_id: str) -> list[WalletIdentity]:
        try:
            response = (
                self.supabase.table("screener_wallet_identities")
                .select("namespace,identity_scope,address")
                .eq("user_id", user_id)
                .order("namespace")
                .order("identity_scope")
                .order("address")
                .execute()
            )
        except APIError as exc:
            # Preserve existing logins before the optional wallet migration is
            # installed. Never conceal a missing table once wallets are enabled.
            if not getattr(self.settings, "wallet_auth_enabled", False) and exc.code in {"42P01", "PGRST205"}:
                return []
            raise HTTPException(status_code=503, detail="Wallet information service unavailable") from exc
        except Exception as exc:
            raise HTTPException(status_code=503, detail="Wallet information service unavailable") from exc
        return [WalletIdentity(**row) for row in response.data or []]

    def _find_bch_wallets_for_user(self, user_id: str) -> list[WalletIdentity]:
        if not getattr(self.settings, "bch_identity_enabled", False):
            return []
        try:
            principals = (
                self.supabase.table("screener_bch_principals")
                .select("id")
                .eq("user_id", user_id)
                .execute()
                .data
                or []
            )
            wallets: list[WalletIdentity] = []
            for principal in principals:
                rows = (
                    self.supabase.table("screener_bch_wallets")
                    .select("network,address")
                    .eq("principal_id", principal["id"])
                    .is_("revoked_at", "null")
                    .execute()
                    .data
                    or []
                )
                wallets.extend(
                    WalletIdentity(
                        namespace="bch",
                        identity_scope=row["network"],
                        address=row["address"],
                    )
                    for row in rows
                )
            return wallets
        except APIError as exc:
            if exc.code in {"42P01", "PGRST205"}:
                raise HTTPException(
                    status_code=503,
                    detail="BCH identity tables are unavailable. Apply sql/bch_identity.sql.",
                ) from exc
            raise HTTPException(status_code=503, detail="BCH wallet information service unavailable") from exc
        except Exception as exc:
            raise HTTPException(status_code=503, detail="BCH wallet information service unavailable") from exc

    def _build_auth_user(self, user: dict[str, Any]) -> AuthUser:
        return AuthUser(
            id=str(user["id"]),
            phone=str(user.get("phone") or ""),
            invite_code=str(user.get("invite_code") or ""),
            free_credits=user.get("free_credits") or 0,
            reward_credits=user.get("reward_credits") or 0,
            email=str(user.get("email") or ""),
            first_name=str(user.get("first_name") or ""),
            last_name=str(user.get("last_name") or ""),
            user_type=str(user["user_type"]) if user.get("user_type") is not None else None,
        )

    def _find_user_by_email(self, email: str) -> dict[str, Any] | None:
        try:
            response = (
                self.supabase.table("user")
                .select("*")
                .eq("email", email)
                .order("created_at", desc=False)
                .limit(1)
                .execute()
            )
        except Exception as exc:
            raise HTTPException(status_code=401, detail="用户信息获取失败") from exc

        rows = response.data or []
        return rows[0] if rows else None

    def _find_user_by_id(self, user_id: str) -> dict[str, Any] | None:
        try:
            response = (
                self.supabase.table("user")
                .select("*")
                .eq("id", user_id)
                .limit(1)
                .execute()
            )
        except Exception as exc:
            raise HTTPException(status_code=401, detail="用户信息获取失败") from exc

        rows = response.data or []
        return rows[0] if rows else None

    def _create_google_user(
        self,
        email: str,
        google_id: str,
        first_name: str | None,
        last_name: str | None,
        ip_address: str | None,
    ) -> dict[str, Any]:
        initial_free_credits = int(os.getenv("INITIAL_FREE_CREDITS", "0"))
        now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        payload = {
            "email": email,
            "google_id": google_id,
            "first_name": first_name,
            "last_name": last_name,
            "invite_code": self._generate_invite_code(),
            "free_credits": 0,
            "reward_credits": initial_free_credits,
            "ip_address": ip_address,
            "created_at": now,
            "updated_at": now,
            "user_source": "stock_screener",
        }

        try:
            response = self.supabase.table("user").insert(payload).execute()
        except Exception as exc:
            raise HTTPException(status_code=400, detail="Google用户创建失败") from exc

        rows = response.data or []
        if not rows:
            raise HTTPException(status_code=400, detail="Google用户创建失败")
        return rows[0]

    def _create_naver_user(
        self,
        email: str,
        naver_id: str,
        first_name: str | None,
        ip_address: str | None,
    ) -> dict[str, Any]:
        initial_free_credits = int(os.getenv("INITIAL_FREE_CREDITS", "0"))
        now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        payload = {
            "email": email,
            "naver_id": naver_id,
            "first_name": first_name,
            "invite_code": self._generate_invite_code(),
            "free_credits": 0,
            "reward_credits": initial_free_credits,
            "ip_address": ip_address,
            "created_at": now,
            "updated_at": now,
            "user_source": "stock_screener",
        }

        try:
            response = self.supabase.table("user").insert(payload).execute()
        except Exception as exc:
            raise HTTPException(status_code=400, detail="Naver用户创建失败") from exc

        rows = response.data or []
        if not rows:
            raise HTTPException(status_code=400, detail="Naver用户创建失败")
        return rows[0]

    def _link_google_account(self, user_id: Any, google_id: str) -> None:
        now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        try:
            (
                self.supabase.table("user")
                .update({"google_id": google_id, "updated_at": now})
                .eq("id", user_id)
                .execute()
            )
        except Exception as exc:
            raise HTTPException(status_code=400, detail="Google账号绑定失败") from exc

    def _link_naver_account(self, user_id: Any, naver_id: str) -> None:
        now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        try:
            (
                self.supabase.table("user")
                .update({"naver_id": naver_id, "updated_at": now})
                .eq("id", user_id)
                .execute()
            )
        except Exception as exc:
            raise HTTPException(status_code=400, detail="Naver账号绑定失败") from exc

    def _request_json(self, request: urllib.request.Request, error_message: str) -> dict[str, Any]:
        try:
            with urllib.request.urlopen(request, timeout=10) as response:
                return json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            raise HTTPException(status_code=401, detail=f"{error_message}: {detail}") from exc
        except urllib.error.URLError as exc:
            raise HTTPException(status_code=502, detail=error_message) from exc

    def _validate_redirect_uri(self, redirect_uri: str) -> str:
        parsed = urllib.parse.urlparse(redirect_uri)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise HTTPException(status_code=400, detail="redirect_uri must be an absolute HTTP(S) URL")
        return urllib.parse.urlunparse(parsed)

    def _generate_invite_code(self) -> str:
        return uuid4().hex[:8].upper()

    def _build_oauth_state(
        self, redirect_uri: str, secret: str, callback_url: str | None = None
    ) -> str:
        normalized_redirect_uri = self._validate_redirect_uri(redirect_uri)
        payload = {
            "redirect_uri": normalized_redirect_uri,
            "nonce": secrets.token_urlsafe(16),
            "iat": int(time.time()),
        }
        if callback_url is not None:
            payload["callback_url"] = self._validate_redirect_uri(callback_url)
        return sign_payload(
            payload,
            secret,
        )
