# Contributing

1. Fork the repository and create a topic branch.
2. Install Node.js 22.12+ and run `npm ci`.
3. Run `npm run dev` and exercise both desktop and mobile modes.
4. Run `npm test` and `npm run build`.
5. Open a pull request explaining what changed, how it was verified, and any scientific or data assumptions.

For provider-related bugs include a redacted request, time, provider status, and expected behavior. Don't include API secrets, personal passenger data or unlicensed raw datasets.

For numerical contributions add tests, cite the physical formulation and document the valid parameter range. Label assumptions and avoid claims of measured airflow or exact aircraft geometry. Prefer deterministic fixtures over tests requiring live API access.

By submitting a change you agree to license that change under the project's MIT license; third-party material must be compatible and appropriately attributed.
