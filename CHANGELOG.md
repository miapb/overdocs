# Changelog

What changed for people who run a hub. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow [Semantic Versioning](https://semver.org/); before 1.0, a minor version may break things.

## [Unreleased]

## [0.2.0] - 2026-12-08

### Added

- Overview folds long sections behind their first sentence, with a button to read the section. Find in page
  still finds text in a folded section and opens it, in browsers that support it.

### Changed

- Edit hub shows its files relative to the hub folder instead of as full paths.

### Fixed

- Saving a repo in Edit hub that can't be read, such as a private repo without a token, now says so on the page
  instead of only in the terminal.

## [0.1.0] - 2026-12-07

First public release: one static docs site from the Markdown in GitHub, GitLab, Azure DevOps and local repos, with
Developer and Overview modes, project pages drawn from the code, a glossary, What changed, Doc gaps, optional AI
summaries and Ask the docs, and `npm create overdocs` to start a hub.

[Unreleased]: https://github.com/miapb/overdocs/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/miapb/overdocs/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/miapb/overdocs/releases/tag/v0.1.0
