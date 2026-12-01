from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_authenticated_user
from app.core.security import create_access_token, verify_and_update_password
from app.database import get_db
from app.models.users import AdminUser
from app.schemas.auth import AuthenticatedUser, LoginRequest, LogoutResponse, TokenResponse

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    """Authenticate an admin or mess_staff account and return a JWT access token."""
    normalized_email = payload.email.strip().lower()
    user = db.scalar(select(AdminUser).where(AdminUser.email == normalized_email))

    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    verified, replacement_hash = verify_and_update_password(payload.password, user.password_hash)
    if not verified:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if replacement_hash is not None:
        user.password_hash = replacement_hash
        db.add(user)
        db.commit()
        db.refresh(user)

    token, expires_in, expires_at = create_access_token(user_id=user.id, role=user.role)
    return TokenResponse(
        access_token=token,
        token_type="bearer",
        expires_in=expires_in,
        expires_at=expires_at,
        user=AuthenticatedUser.model_validate(user),
    )


@router.get("/me", response_model=AuthenticatedUser)
def read_current_user(
    current_user: AdminUser = Depends(require_authenticated_user),
) -> AuthenticatedUser:
    """Return the currently authenticated user's profile."""
    return AuthenticatedUser.model_validate(current_user)


@router.post("/logout", response_model=LogoutResponse)
def logout(
    _current_user: AdminUser = Depends(require_authenticated_user),
) -> LogoutResponse:
    """Stateless JWT logout endpoint.

    MessIQ uses stateless JWT access tokens without a server-side token blacklist.
    Clients must discard the bearer token locally on logout.
    """
    return LogoutResponse(
        message="Logged out",
        detail="Stateless JWT access tokens are not revoked server-side; discard the token on the client.",
    )
