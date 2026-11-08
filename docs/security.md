# Security Baseline

- Secrets are environment variables and must never be committed.
- Passwords must be hashed with a modern password hashing function.
- Refresh tokens should be stored in secure, HTTP-only cookies and rotated.
- Apply rate limits, input validation, ownership checks, and least privilege.
- Never expose stack traces or secrets in production errors.
- This project is a banking simulation, not a licensed financial institution.
