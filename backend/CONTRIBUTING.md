# Contributing to MovieBox API

🎉 First off, thanks for taking the time to contribute! 🎉

The following is a set of guidelines for contributing to **MovieBox API**. These are mostly guidelines, not rules. Use your best judgment, and feel free to propose changes to this document in a pull request.

## 🛠️ How Can I Contribute?

### Reporting Bugs
- Use the [GitHub Issues](https://github.com/walterwhite-69/Moviebox-API/issues) to report bugs.
- Describe the expected behavior and the actual behavior.
- Include steps to reproduce the issue.
- Mention your environment (Python version, OS, etc.).

### Suggesting Enhancements
- Check if the enhancement has already been suggested.
- Open an issue and describe the feature you'd like to see and why it would be useful.

### Pull Requests
1. **Fork the repository** and create your branch from `main`.
2. **If you've added code that should be tested**, add tests.
3. **Smoke-test your endpoints** against the live upstream (there is no automated test suite).
4. **Format your code** according to PEP 8 standards.
5. **Issue a pull request!**

## 💻 Development Workflow

1. Configure credentials:
   ```bash
   cp .env.example .env
   ```
   Fill in `MOVIEBOX_SECRET_KEY_B64`, `MOVIEBOX_SECRET_KEY_ALT_B64`, and `RAPIDAPI_KEY`. `.env` is gitignored.
2. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
3. Run the developer server:
   ```bash
   uvicorn api:app --host 0.0.0.0 --port 8000 --reload
   ```
4. Verify your changes against the live upstream:
   ```bash
   curl http://localhost:8000/search?q=Avatar
   curl http://localhost:8000/football/live
   ```
   There is no automated test suite in this repository.

## 📜 Code of Conduct

Help us keep this project open and inclusive. Please be respectful and professional in all interactions.

---

*Thank you for making MovieBox API better!*
