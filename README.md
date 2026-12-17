# Codex Agent Office

**A virtual office for managing AI coding agents, from the first question to the final diff.**

Codex Agent Office is a Windows web app that turns a local project into a shared workspace for a team of Codex agents. Give the manager a goal, choose a plan, and follow the work through implementation and independent review. You decide when the task is complete.

> **Source available for inspection.** The office artwork is free to reuse in noncommercial projects. The application code has separate restrictions. Read the [permissions](LICENSE.md) before using either.

## Desktop and phone tour

Select any screenshot to see it full size. The project and usage figures are fictional.

### Studio

See your team at work in the pixel-art office.

| Desktop | Phone |
| :---: | :---: |
| [<img src="docs/screenshots/desktop-studio.png" width="640" alt="Studio on desktop">](docs/screenshots/desktop-studio.png) | [<img src="docs/screenshots/phone-studio.png" width="180" alt="Studio on phone">](docs/screenshots/phone-studio.png) |

### Manager

Ask Rowan to plan a task by typing or speaking.

| Desktop | Phone |
| :---: | :---: |
| [<img src="docs/screenshots/desktop-manager.png" width="640" alt="Manager on desktop">](docs/screenshots/desktop-manager.png) | [<img src="docs/screenshots/phone-manager.png" width="180" alt="Manager on phone">](docs/screenshots/phone-manager.png) |

### Team

Choose your specialists and assign their models.

| Desktop | Phone |
| :---: | :---: |
| [<img src="docs/screenshots/desktop-team.png" width="640" alt="Team on desktop">](docs/screenshots/desktop-team.png) | [<img src="docs/screenshots/phone-team.png" width="180" alt="Team on phone">](docs/screenshots/phone-team.png) |

### Token usage

Compare new input, cached input and output across the team.

| Desktop | Phone |
| :---: | :---: |
| [<img src="docs/screenshots/desktop-usage.png" width="640" alt="Token usage on desktop">](docs/screenshots/desktop-usage.png) | [<img src="docs/screenshots/phone-usage.png" width="180" alt="Token usage on phone">](docs/screenshots/phone-usage.png) |

### Task help

Ask Rowan why a task stalled and what to try next.

| Desktop | Phone |
| :---: | :---: |
| [<img src="docs/screenshots/desktop-help.png" width="640" alt="Task help on desktop">](docs/screenshots/desktop-help.png) | [<img src="docs/screenshots/phone-help.png" width="180" alt="Task help on phone">](docs/screenshots/phone-help.png) |

### Sound & Play

Switch to night mode and visit the audio desk.

| Desktop | Phone |
| :---: | :---: |
| [<img src="docs/screenshots/desktop-night.png" width="640" alt="Sound & Play on desktop">](docs/screenshots/desktop-night.png) | [<img src="docs/screenshots/phone-night.png" width="180" alt="Sound & Play on phone">](docs/screenshots/phone-night.png) |

## Review choices and account limits

Rowan recommends one independent reviewer for small implementation plans. That reviewer checks the code and tests in one session. Complex work gets separate checks. Check the recommendation in Manager and adjust **Combine review and testing** before approval. If only your playtest remains, try the change and approve it locally or request edits. Approving requires no extra model call and keeps release checks separate.

Open **Settings → Token usage** to read the signed-in Codex account's reported limits and reset times. Use **Refresh** to check again. Availability varies by sign-in. Project filters apply to recorded task usage. Cached input is already included in input.

### Action Inbox and review recovery

Turn on **Settings → Plugins → Action Inbox** to see pending plan approvals, blocked assignments, playtests, paused work and audio reviews across projects. It starts off. Choose a project or category and open a row to jump to its assignment or audio batch. Returning keeps the filters. Opening an item never starts work.

When a review stops, open the saved assignment in Manager. **Resume missing checks** appears when a completed check still matches the approved work, its dependencies and the available evidence. **Run full review** requests a fresh pass. Changed evidence requires fresh checks. A saved check cannot grant final approval.

If local Markdown edits are the only obstacle to starting a mixed implementation, choose **Keep docs read-only** in Manager or Task help when documentation can wait. Pinewater checks the remaining paths and attachments, saves a new draft and waits for your approval. This action costs no AI tokens. Staged, ignored or required paths and unfinished dependent tasks keep their usual protections.

For a known audio brief, enable Audio production and use **Manager → Quick audio plan** to prepare 1–12 private previews without a planning call. Approving the draft starts production and consumes Codex usage.

**Settings → Token usage → Pipeline** breaks usage down by stage and shows command counts, review reuse and the two-task Action Inbox comparison. Repeated commands may be necessary. The comparison measures uncached input plus output and includes a stopped consultation in the earlier run. It measures one run per task and version.


## Guided task recovery

Open an implementation plan in Manager to check its files and see who needs to act next. If another assignment holds a file, open that assignment and review the saved work. **Return to previous task** brings you back with your draft intact. **Check again** rechecks readiness without starting work or spending Codex tokens. Expand the details to inspect affected files, or use **Ask Rowan for help** to investigate. Sending a question uses Codex.

## Manager shortcuts and task help

Open **Manager** to draft a plan. The lifebuoy opens **Task help** for a specific assignment. Enable **Dictation** in Plugins to use the waveform for conversation or the microphone to dictate a draft. The same shortcuts appear in the main chat bar.

**Diagnose this task** sends the selected task context to Codex. **Preview app fix** lets Rowan inspect a temporary copy of the office source and propose a patch. Review the diff carefully. Applying a patch changes local app files, including server code if selected. Test, rebuild and restart separately.

## Build a team for each project

Open **Team → Edit team** to choose the five-person Core team, the ten-person Game studio, or a custom roster. Keep Rowan as manager and choose two to nine specialists. A custom member gets a name, a role, a brief describing their responsibilities, and an available desk and character.

Select a teammate to change their **Codex model**. Everyone starts on **Automatic · Codex default**. Choices save per project and can be reset individually.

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

## What the source includes

This repository contains the React dashboard, Phaser office, original office artwork, local Windows service, team editor, and automated tests. The screenshots use a demo project. The app starts with an empty workspace. The browser walkthrough builds a disposable example and simulates agent responses.

There are no bundled client projects, accounts, or private workspaces. The optional Unity connector checks a locally configured relay against the selected project. Project-specific test suites are outside this repository.

### Development reference for authorized users

The Windows launcher uses Node.js 24 or newer, npm, and Git. It installs the locked dependencies, builds the client, and starts the office on the loopback interface. Codex requests require a signed-in account and may incur usage costs.

| Command | Purpose |
| --- | --- |
| `npm.cmd ci` | Install locked dependencies |
| `npm.cmd run build` | Type-check and build the dashboard |
| `npm.cmd test` | Run automated tests |
| `npm.cmd run test:visual` | Run the Edge walkthrough with a temporary workspace |

Optional speech recognition uses a locally installed Whisper runtime or the browser's speech service. The local setup script downloads a runtime and English model and verifies their checksums. Local profiles, assignment logs, backups, and speech runtime files are excluded from Git.

## About this project

An independent project by [Topzic](https://github.com/Topzic). See [code and artwork permissions](LICENSE.md).


## Voice and office setup

Open **Settings → Office setup** to check sign-in, choose a project, set up the team and configure voices. The optional live test consumes Codex usage. Under **Settings → Plugins**, install and enable Kokoro, adjust each person’s voice, and turn on background audio. See [sound credits](public/audio/CREDITS.md). Settings are saved on the current browser.

Use **Manager → Talk to Rowan** for questions without creating work. Stop the microphone to transcribe and review the text. Sending on stop is optional with local Whisper. Tap the mic to interrupt a spoken reply. Each submitted question uses Codex. Staff announcements and local voice playback do not. The conversation clears on exit and its reported usage stays in Token usage.

## Desk music and manager shortcut

Tap the waveform beside the dictation mic to talk to Rowan. Stop and check the transcript before sending. In Sound & Play, tap the audio desk or either speaker to toggle the [CC0 lo-fi loop by omfgdude](https://opengameart.org/node/74097). Adjust volume in Settings > Plugins.

## Tasks

Use Open, Pin, Favourite or Delete on each task. Delete asks for confirmation and moves inactive tasks to Trash, where you can restore them. Project files and usage records stay intact. Retry planning asks before spending tokens on a new plan. If the saved plan is unchanged, you can start it from the same dialog.

## Audio production

Open **Settings → Plugins → Audio production** with a project selected. Enable it for that project. Use Local library to audition up to twelve references or the built-in chime without a model call. Ask the audio designer for a batch to spend one Codex turn on recipes. The designer uses their project notes and model. Local Stable Audio is optional and off by default. Only select it if its weights are downloaded and terms accepted.

Play the reel and choose Keep, Skip or Revise on each take. To save one clip, choose Skip all and then Keep on your favourite. Send revision requests separately. Approval exports selected mono 48 kHz 24-bit WAVs and a manifest under the private data folder shown in the panel. Save WAV downloads a copy. Revision requests create a new batch. Older exports stay intact. For a Unity game, choose **Draft Unity integration plan** to link approved clips to a new assignment. Review the text paths and sound destinations before approving. Pinewater installs the WAVs and metadata under `Assets/PinewaterAudio/Resources` when it applies the approved code edits. Existing files are protected. Check playback in Unity. Never use a demonstration walking sequence as a single step. Ask for individual contacts.

The server reads a local Python interpreter path from runtime/sound-python.local. Use a trusted environment with NumPy, SciPy, soundfile and imageio-ffmpeg. For optional offline AI install Stable Audio 3 and cache Small-SFX in the same OS account. To seed a private library, place short mono 48 kHz 24-bit WAVs in `data/sounds/<project-id>/library` and list their extensionless names in index.json as a JSON array. Use letters, numbers, underscores and hyphens only. Keep the private audio folder alongside database backups as the WAV files are separate.

## Tasks and desk controls

Tasks includes current assignments and previous reports. Settings → Plugins opens a list with one page per plugin. In Sound & Play, the music note toggles playback and the waveform opens the latest pending sound batch. The badge counts pending batches. New installations start with optional plugins off. Disabling either plugin hides its shortcut. The equalizer fills the screen behind the pop filter and rests on a purple baseline.

The last Office setup step and Settings → Plugins share the same switches. Select the plugin name for detailed settings. Audio production applies to the selected project, while music, ambience, voice playback and dictation are browser preferences. Enabling a microphone control does not start recording. Audio production offers an explicit installer for the base tools using uv or Python 3.11–3.13. The optional Stable Audio model requires separate setup and acceptance of its terms.

## Creative reviews and recovery

Open Settings → Plugins and enable Artwork production or Audio production for a project. The same choices appear during Office setup. If an assignment calls for PNG files, open Artwork from Manager or Task help. The palette shortcut is in the Design loft and the waveform is in Sound & Play. Action Inbox can also open pending collections.

- **Approve** saves a single selection privately. **Skip** leaves it out. Use **Revise** to write individual feedback, add shared direction if needed and send only the marked work. No new plan is needed for a creative revision. Unsent feedback stays in this browser. Private previews and committed review decisions live on the office computer.
- **Artwork** accepts visible PNGs up to 8 MB and 16 megapixels. Click a preview to expand it, compare versions, zoom or check cropping with the menu mockup. Image generation sends the displayed brief, relevant versions and references to Codex after confirmation. It consumes your allowance and depends on account and model access. The first successful delivery verifies the connection. Import remains available independently.
- **Audio** supports waveform seeking, looping, audition volume, version playback and restoration. Export only the approved selection for handoff. The original exported WAVs remain unchanged when a revision creates new takes.
- **Project style** saves future creative direction. Individual revision notes apply to the requested item. Review the asset list and implementation scope separately before Unity changes. Back up the office data directory including private artwork and sound files alongside the database.

When an employee needs a scope change, Manager and Task help show the affected files and the consequence of approving. A local script request is limited to an isolated JavaScript calculation over the displayed text files. It has no host shell, disk or network access. Declining leaves the work paused. Reopen the request or give a different approach without restarting planning.
