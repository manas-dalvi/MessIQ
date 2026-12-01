from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import TokenValidationError, decode_access_token
from app.database import get_db
from app.models.users import AdminUser

# auto_error=False ensures missing credentials consistently return 401 Unauthorized
bearer_scheme = HTTPBearer(auto_error=False)


def _unauthorized(detail: str = "Not authenticated") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> AdminUser:
    """Validate the Bearer JWT and return the active authenticated AdminUser."""
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise _unauthorized("Missing authentication credentials")

    try:
        token_data = decode_access_token(credentials.credentials)
    except TokenValidationError as exc:
        raise _unauthorized("Invalid or expired authentication token") from exc

    user = db.scalar(select(AdminUser).where(AdminUser.id == token_data["user_id"]))
    if user is None or not user.is_active:
        raise _unauthorized("Authentication failed")

    if user.role != token_data["role"]:
        raise _unauthorized("Authentication failed")

    return user


def require_authenticated_user(
    current_user: AdminUser = Depends(get_current_user),
) -> AdminUser:
    """Require any active authenticated staff or admin user."""
    return current_user


def require_admin(
    current_user: AdminUser = Depends(get_current_user),
) -> AdminUser:
    """Require an active user with the ``admin`` role."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges required",
        )
    return current_user


def require_mess_staff(
    current_user: AdminUser = Depends(get_current_user),
) -> AdminUser:
    """Require an active user authorized for daily mess operations (``mess_staff`` or ``admin``)."""
    if current_user.role not in {"mess_staff", "admin"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Mess staff privileges required",
        )
    return current_user
