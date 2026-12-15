# Codex Agent Office

**A virtual office for managing AI coding agents, from the first question to the final diff.**

Codex Agent Office is a Windows web app that turns a local project into a shared workspace for a team of Codex agents. Give the manager a goal, choose a plan, and follow the work through implementation and independent review. You decide when the task is complete.

> **Public showcase** · This repository describes the app. The application, source code, artwork, and private workspaces are kept separately.

## A task from start to finish

Imagine your documentation site has a search box that loses its filters when readers open a result.

1. **Investigate.** Ask the manager to trace where the filters disappear. The team can research the issue before making changes.
2. **Choose a plan.** Compare proposed fixes. Turn a recommendation into a draft with a writer, file list, and acceptance checks. Reopen the draft later without repeating the investigation.
3. **Approve the scope.** Review the proposed files and tests before the writer starts. A wider scope needs fresh approval.
4. **Inspect the work.** Follow the targeted edits in a diff. Reviewers check the implementation and test evidence. A blocked task shows what is missing and the next step.
5. **Make the call.** Try the search yourself. Approve to finish, or request a change such as preserving filters when using the Back button. Feedback goes to the writer, then through review again.

Completing an assignment and committing its changes are separate decisions.

## Inside the office

| Question | Where to look |
| --- | --- |
| Who is working on what? | Pan across three connected pixel-art rooms. Select a teammate to see their role and assignments. |
| What did the team decide? | Open the conversation and run log for plans, review notes, test evidence, and attached screenshots. |
| How much did the work use? | Compare token usage by person, assignment, or day. Cached input is shown as part of total input. |
| Can I revisit another idea? | Find the original report in the archive and open a different recommendation. |
| Can I speak my request? | Dictate an editable draft with optional local Whisper transcription. Review it before sending. |

## How it works

The dashboard runs in a browser and connects to a local Windows service. React handles the workspace, Phaser renders the office, and SQLite stores local assignment history. Codex handles AI work through an authenticated account. The office animation itself never starts an AI job.

## About this project

An independent project by [Topzic](https://github.com/Topzic). This showcase has no installer or public source release. It grants no license to use, sell, redistribute, or adapt the application or its artwork, including for personal or internal organizational use.
