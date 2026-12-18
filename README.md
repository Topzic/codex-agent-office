# Codex Agent Office

**A virtual office for managing AI coding agents, from the first question to the final diff.**

Codex Agent Office is a Windows web app that turns a local project into a shared workspace for a team of Codex agents. Ask a question, give Rowan a direct task, or switch on planning before implementation. You decide when the task is complete.

> **Source available for inspection.** The office artwork is free to reuse in noncommercial projects. The application code has separate restrictions. Read the [permissions](LICENSE.md) before using either.

## Chat with Rowan

Open **Manager** or use the office message bar. On phones, tap **+** for Plan mode, file attachments and optional dictation. Chats keep their history, questions, screenshots, plans and assignments together. **New chat** starts with fresh conversation history. Reopen an earlier chat under **Tasks → Chats** or search by its title or a message. Rename, pin, favourite or archive chats from the chat controls.

| Composer | What happens when you send |
| --- | --- |
| **Plan on** | Rowan checks the project, asks about decisions and presents an editable plan for work. Choose **Approve and build**, request changes in chat, or select **Research only** for a read-only assignment. |
| **Plan off** | Questions get answers. A direct instruction such as “fix the search filters” can start tracked work and change the selected project immediately. |

Plan starts on for new projects. The last setting becomes the default for new chats in that project. Existing chats retain their own switch. Toggling the switch never approves a pending plan. Messages sent during work guide the active turn. If a question needs your answer, choose an option or write your own response. The optional Action Inbox can take you back to a waiting chat.

Rowan can consult named teammates, delegate implementation and request an independent review. Only one employee edits a given project at a time. Other projects can run while a build is active. A closed browser tab leaves the service running. After a service interruption, review saved changes and use **Resume**. Pausing or stopping keeps edits already made.

### Files and verification

Pinewater records the working contents before an edit. Each incremental text edit checks that the file still matches what the agent read. A changed file must be reread. Keep unrelated work intact by checking the diff, especially when another application is saving the same file. Changes to files with pre-existing edits stay outside Pinewater’s commit action. A local commit requires separate confirmation. Pinewater never pushes.

Commands run in the Codex sandbox. Source edits use the studio’s file tools. Tests that require unavailable software, unrestricted writes or a live game may need a manual check. **Ready for testing** lets you continue working on other requests. Review the report for unverified steps. Accepting a result locally does not turn missing evidence into a passing test.

With the relevant production plugin enabled, explicitly request new artwork or sounds in your message or approved brief. Review previews in the linked studio, choose or export versions, then use **Install approved assets and continue** on the assignment for supported Unity projects. Generation and specialist calls consume account usage.

The local office database and Codex threads both retain conversation context. Send only project material you want Codex to process. **Classic assignment** keeps the earlier file-list workflow available for existing assignments and their recovery controls.

For a disposable live check, run `node scripts/chat-plan-test.ts --live`. To compare one direct edit against the bundled Codex CLI, run `node scripts/chat-benchmark.ts --live`. Both commands use your Codex allowance.

## Desktop and phone tour

Select any screenshot to see it full size. The project and usage figures are fictional.

### Studio

See your team at work in the pixel-art office.

| Desktop | Phone |
| :---: | :---: |
| [<img src="docs/screenshots/desktop-studio.png" width="640" alt="Studio on desktop">](docs/screenshots/desktop-studio.png) | [<img src="docs/screenshots/phone-studio.png" width="180" alt="Studio on phone">](docs/screenshots/phone-studio.png) |

### Manager

Type or dictate a message to Rowan. These earlier screenshots show the classic assignment controls.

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

## Classic review choices and account limits

Rowan recommends one independent reviewer for small implementation plans. That reviewer checks the code and tests in one session. Complex work gets separate checks. Check the recommendation in Manager and adjust **Combine review and testing** before approval. If only your playtest remains, try the change and approve it locally or request edits. Approving requires no extra model call and keeps release checks separate.

Open **Settings → Token usage** to read the signed-in Codex account's reported limits and reset times. Use **Refresh** to check again. Availability varies by sign-in. Project filters apply to recorded task usage. Cached input is already included in input.

### Action Inbox and review recovery

Turn on **Settings → Plugins → Action Inbox** to see pending plan approvals, blocked assignments, playtests, paused work and audio reviews across projects. It starts off. Choose a project or category and open a row to jump to its assignment or audio batch. Returning keeps the filters. Opening an item never starts work.

When a review stops, open the saved assignment in Manager. **Resume missing checks** appears when a completed check still matches the approved work, its dependencies and the available evidence. **Run full review** requests a fresh pass. Changed evidence requires fresh checks. A saved check cannot grant final approval.

If local Markdown edits are the only obstacle to starting a mixed implementation, choose **Keep docs read-only** in Manager or Task help when documentation can wait. Pinewater checks the remaining paths and attachments, saves a new draft and waits for your approval. This action costs no AI tokens. Staged, ignored or required paths and unfinished dependent tasks keep their usual protections.

For a known audio brief, enable Audio production and use **Manager → Quick audio plan** to prepare 1–12 private previews without a planning call. Approving the draft starts production and consumes Codex usage.

**Settings → Token usage → Pipeline** breaks usage down by stage and shows command counts, review reuse and the two-task Action Inbox comparison. Repeated commands may be necessary. The comparison measures uncached input plus output and includes a stopped consultation in the earlier run. It measures one run per task and version.


## Classic task recovery

Open an implementation plan in Manager to check its files and see who needs to act next. If another assignment holds a file, open that assignment and review the saved work. **Return to previous task** brings you back with your draft intact. **Check again** rechecks readiness without starting work or spending Codex tokens. Expand the details to inspect affected files, or use **Ask Rowan for help** to investigate. Sending a question uses Codex.

## Manager shortcuts and task help

Use **Manager** for ongoing conversations. Open **Task help** for a classic assignment diagnosis. Enable **Dictation** in Plugins to use the microphone.

**Diagnose this task** sends the selected task context to Codex. **Preview app fix** lets Rowan inspect a temporary copy of the office source and propose a patch. Review the diff carefully. Applying a patch changes local app files, including server code if selected. Test, rebuild and restart separately.

## Build a team for each project

Open **Team → Edit team** to choose the five-person Core team, the ten-person Game studio, or a custom roster. Keep Rowan as manager and choose two to nine specialists. A custom member gets a name, a role, a brief describing their responsibilities, and an available desk and character.

Select a teammate to change their **Codex model**. Everyone starts on **Automatic · Codex default**. Choices save per project and can be reset individually.

## A classic assignment from start to finish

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

Use the microphone in the composer to dictate a message. Review the transcript before sending. Local Whisper can send on stop if you enable it. Plan mode applies to spoken messages too.

## Desk music

In Sound & Play, tap the audio desk or either speaker to toggle the [CC0 lo-fi loop by omfgdude](https://opengameart.org/node/74097). Adjust volume in Settings > Plugins.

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

When a classic assignment needs a scope change, Manager and Task help show the affected files and the consequence of approving. A local script request is limited to an isolated JavaScript calculation over the displayed text files. It has no host shell, disk or network access. Declining leaves the work paused. Reopen the request or give a different approach without restarting planning.

### Archiving work

Under **Tasks → Assignments**, choose **Archive** on a task. Find it under **Tasks → Archives** and choose **Unarchive** to bring it back. Archived tasks keep their status, history and contribution to progress. Trash and chat history are separate.

Under **Settings → Plugins → Audio production**, select a batch and choose **Archive batch**. Open **Archives** and choose **Unarchive** to return a batch to the sound desk with its takes and decisions intact. Archived batches leave the pending count. The archive never moves project files or deletes audio.

**Action Inbox** opens on Active. Switch to Archived beside Category to find archived requests that still need a decision. Choose Unarchive to return one to Active. Only active items count toward the badge. Completed work stays in Tasks.

### Desk activity

The office uses the current team, chat phase, names and work descriptions to animate relevant desks alongside Rowan. Team labels inferred activity as **Desk animation**. This visual cue may approximate the specialty. It never starts another conversation or spends tokens. Existing consultations, assignments and reviews run as before.

## Pixel Art Studio

The confirmation shows how many Codex requests are planned. After sample approval, new sprites can share a palette and reusable layers in groups of up to four through 32×32 and two through 48×48. Larger sprites and revisions run individually. Each sprite keeps its own editable source and review history.

In one comparison using the same brief and approved reference for 13 native 32×32 food sprites, grouping reduced requests from 13 to 4 and total input plus output tokens from 171,853 to 59,866 (including cached input). Excluding cached input, the totals were 63,693 and 26,586. The grouped run took 408.5 seconds. The earlier run spanned 621.5 seconds between first and last completions, excluding time spent generating its first sprite. These are observations from one pair of runs. Inspect the results at actual size because shared designs can change individual details.

Open **Settings → Plugins → Pixel Art Studio** with a project selected. Enabling this plugin also enables the shared Artwork production gallery. For generation, choose a team with an Art department and install Aseprite locally. Pinewater searches the standard Windows install, Steam and a Desktop source build. For another location set the ASEPRITE_PATH environment variable to the absolute executable path before starting the office. Restart the office service after updating the app.

1. Save optional style notes and up to six project-relative reference PNG paths. Each batch snapshots its settings. References supply color frequencies and visible bounds. The latest image is also passed to the model, with an approved sample or revision taking priority.
2. Choose a square canvas from 8 to 128 pixels, provide names and a brief, then create the batch. Creating the list is local. Approving generation uses Codex for the design. Explicit pixel art requests in Rowan's artwork workflow also use this renderer.
3. Inspect the first sample at actual size and enlarged, optionally with a pixel grid. Approve it before generating additional sprites. Mark revisions individually. The gallery rejects mismatched dimensions, translucent edges and palettes over 32 colors. Use four or more distinct colors and visible content. Missing transparent padding is filled locally. Pixel Art Studio checks palette keys before rendering. It repairs casing, extra transparent padding and small gaps with unambiguous neighboring colors locally. If a sprite still fails, the other sprites continue. The counter shows ready, failed and remaining previews. Retry a single failed sprite or all failed sprites after checking the confirmation list. Successful sprites are excluded from retries. Cancellation still stops the batch.
4. Download the editable Aseprite file or open a temporary copy on the office PC. Choose Save As to keep edits. Reimport a PNG as a new version. Imported PNGs do not have an editable layer history. Download approved PNGs from the gallery. Game installation remains separate.

Pixel Art Studio builds a fixed Lua drawing script from validated palette indices and sanitized layer names. It runs the local batch renderer with a separate Windows settings directory and compares every exported pixel to the design. The reviewer still decides whether the sprite matches the intended style.
