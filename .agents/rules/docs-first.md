# Docs-First Governance Rule (PINCHA)

1. **Always Stick to `.docs/`**:
   Before modifying architecture, state machine behavior, canvas rendering, or UI components, consult `.docs/prd.md`, `.docs/design.md`, `.docs/agents.md`, and `.docs/tasks.md`.
2. **Update `.docs/` First for New Features**:
   Whenever the user requests a new feature, behavior change, or revision outside the current `.docs/` specification, you MUST update the relevant files in `.docs/` FIRST before writing or editing any code in `src/`.
