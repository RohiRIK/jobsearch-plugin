# Contributing

Thanks for helping.

1. Fork the repository or create a branch.
2. Open a pull request against the `dev` branch. `main` only receives reviewed `dev` → `main` promotion pull requests at release time.
3. CI must pass before a pull request is merged.
4. Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages (for example `fix: ...`, `feat: ...`).
5. Never commit secrets, tokens, credentials or personal data, including in tests and fixtures.
6. Report security issues privately as described in SECURITY.md, not in issues or pull requests.

## Where the code lives

The plugin's code is generated from a private source repository and synced into this repository by an automated workflow, so code changes are made in that private source. Outside contributions (issues, docs, small fixes) are welcome here: open them against `dev` as pull requests, and the maintainer ports them to the private source.
