from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class AuthUser(BaseModel):
    id: str
    phone: str = ""
    invite_code: str = ""
    free_credits: int | float = 0
    reward_credits: int | float = 0
    email: str
    first_name: str = ""
    last_name: str = ""
    user_type: str | None = None


class WalletIdentity(BaseModel):
    namespace: str
    identity_scope: str
    address: str


class CurrentUserResponse(AuthUser):
    wallets: list[WalletIdentity] = Field(default_factory=list)


class AuthResponse(BaseModel):
    access_token: str
    user: AuthUser


class WalletChallengeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    namespace: Literal["eip155"] = "eip155"
    address: str = Field(pattern=r"^0x[0-9a-fA-F]{40}$")
    chain_id: str = Field(pattern=r"^[1-9][0-9]{0,77}$")
    purpose: Literal["login", "bind"] = "login"


class WalletChallengeResponse(BaseModel):
    challenge_id: UUID
    message: str
    expires_at: str


class WalletSignatureRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    challenge_id: UUID
    signature: str = Field(pattern=r"^0x[0-9a-fA-F]{130}$")


class SolanaWalletChallengeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    namespace: Literal["solana"] = "solana"
    address: str = Field(pattern=r"^[1-9A-HJ-NP-Za-km-z]{32,44}$")
    chain_id: str = Field(pattern=r"^[A-Za-z0-9-]{1,32}$")
    purpose: Literal["login", "bind"] = "login"


class SolanaWalletSignatureRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    challenge_id: UUID
    # Phantom commonly returns a base64 encoded 64-byte Ed25519 signature.
    # The service also accepts base58 for clients that preserve Solana's native encoding.
    signature: str = Field(min_length=80, max_length=100)


class NearWalletChallengeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    account_id: str = Field(min_length=2, max_length=64)
    chain_id: Literal["mainnet", "testnet"]
    purpose: Literal["login", "bind", "rotate"] = "login"
    new_public_key: str | None = Field(default=None, min_length=40, max_length=52)

    @model_validator(mode="after")
    def validate_rotation_target(self):
        if (self.purpose == "rotate") != (self.new_public_key is not None):
            raise ValueError("new_public_key is required only for rotation")
        return self


class NearWalletChallengeResponse(WalletChallengeResponse):
    recipient: str
    nonce: str


class NearWalletSignatureRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    challenge_id: UUID
    account_id: str = Field(min_length=2, max_length=64)
    public_key: str = Field(min_length=40, max_length=52)
    signature: str = Field(min_length=88, max_length=88)


class NearWalletRotateRequest(NearWalletSignatureRequest):
    previous_public_key: str | None = Field(default=None, min_length=40, max_length=52)
    previous_signature: str | None = Field(default=None, min_length=88, max_length=88)

    @model_validator(mode="after")
    def validate_previous_proof(self):
        if (self.previous_public_key is None) != (self.previous_signature is None):
            raise ValueError("Both fields of the previous key proof are required")
        return self


class WalletAuthResponse(AuthResponse):
    is_new_user: bool


class WalletBindResponse(BaseModel):
    namespace: str
    address: str
    user_id: str
