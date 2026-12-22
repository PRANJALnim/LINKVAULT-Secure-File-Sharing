# 007. Tokens stored as hashes

**Problem.** The original version generated password-reset tokens with `Math.random()` (predictable), stored them in plain text, and
returned them in the API response, so anyone could reset any account knowing only its email.

**Decision.** Reset tokens and link delete keys are 32 bytes from `crypto.randomBytes`. Only their SHA-256 hash is stored.
Reset tokens are sent only by email, expire in 15 minutes, and are used up by the same `UPDATE` that changes the password
(so two requests can't both use one token). Comparisons are constant-time.

**Why SHA-256 and not bcrypt here.** bcrypt is slow on purpose, to protect guessable human passwords. These tokens are
256 random bits and can't be guessed, so a fast hash is enough and keeps lookups by hash possible.

**Revisit when** tokens need to be revocable in bulk (e.g. "log out everywhere"), which would also need session versioning.
