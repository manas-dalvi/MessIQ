"""Reset demo credentials for local development and demonstration.

This script updates the password hashes for the default administrator and
mess staff accounts in the existing database without modifying any other data,
schema, or record counts.

Safety:
- Fails immediately if APP_ENV is set to 'production'.
- Uses production-grade Argon2id hashing via app.core.security.hash_password.
"""

import sys
from pathlib import Path

# Ensure project root is in sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import settings
from app.core.security import hash_password
from app.database import SessionLocal
from app.models.users import AdminUser

DEMO_ACCOUNTS = [
    {
        "email": "admin@messiq.example.test",
        "role": "admin",
        "password": "AdminDemo!2026",
        "label": "Administrator Portal (Port 3000)",
    },
    {
        "email": "staff1@messiq.example.test",
        "role": "mess_staff",
        "password": "StaffDemo!2026",
        "label": "Mess Operations Portal (Port 3001)",
    },
]


def reset_demo_credentials() -> None:
    if getattr(settings, "APP_ENV", "development").lower() == "production":
        print("ERROR: Cannot reset demo credentials in production environment.", file=sys.stderr)
        sys.exit(1)

    print("MessIQ Local Demo Credential Setup")
    print("===================================")

    with SessionLocal() as db:
        for acc in DEMO_ACCOUNTS:
            user = db.query(AdminUser).filter_by(email=acc["email"]).first()
            if not user:
                print(f"[!] Warning: Account {acc['email']} not found in database. Skipping.")
                continue

            # Update password with Argon2id hash
            new_hash = hash_password(acc["password"])
            user.password_hash = new_hash
            user.is_active = True
            db.add(user)
            print(f"[+] Updated: {acc['label']}")
            print(f"    Email:    {acc['email']}")
            print(f"    Password: {acc['password']}")
            print(f"    Role:     {user.role}")
            print(f"    Hasher:   Argon2id (length: {len(new_hash)})")

        db.commit()

    print("\nDemo credentials successfully initialized.")


if __name__ == "__main__":
    reset_demo_credentials()
