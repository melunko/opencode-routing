# Reip Routing · desktop edition

The right model for each job in the [OpenCode](https://opencode.ai) desktop app. Your main session plans, decides and
checks. It hands searching, planning, coding and the hard problems to helpers, each on a model **you** picked. The mod also
makes the agent itself [code better](#better-coding) and lets you choose [when a conversation is summarised](#when-a-conversation-is-summarised).
[Wersja polska](README.pl.md)

![Choose when a conversation is summarised, how the agent codes and who helps it](docs/settings.png)

## Install

Requires the [OpenCode desktop app](https://opencode.ai/download) 2.7 or newer and git. Open `~/.config/opencode/opencode.jsonc`
(on Windows `C:\Users\<you>\.config\opencode\opencode.jsonc`) and add the mod to `plugins`:

```jsonc
{
  "plugins": ["github:melunko/opencode-routing#main"]
}
```

Restart OpenCode and allow the mod when it asks. Better coding works at once. For helpers, open **Settings › Reip mods › Reip Routing** (`/routing`) and pick a model for at least one of them; the mod never picks a model for you. `#main` keeps it up to date: OpenCode looks for a new version at
every start and once a day. To uninstall, remove the line. All three mods at once: [opencode-mods](https://github.com/melunko/opencode-mods).

## When a conversation is summarised

OpenCode waits until 85% of the model's window is full. With a window of a million tokens that is late and expensive. Open
the **Context** panel: the button above it shows your number, 170,000 tokens at first. Click it and the settings open, where you pick
another one, enter your own from 50,000, or leave it to OpenCode. Less is cheaper, but details can get lost. The number applies to all
conversations, and OpenCode's own figures in the panel follow with the next message.

## Find a model by its technical name

The magnifying glass beside the model (`/find-model`) takes a name such as `deepseek/deepseek-v4.1-flash:nitro`, the way OpenRouter
writes it, and lists your providers that have that model, with prices. If none of them lists the ending, such as `:nitro`, the mod says
so and offers the model without it. Can be switched off in the settings.

## The helpers

| Helper | What it does | Model to pick | Changes files |
| --- | --- | --- | --- |
| **Scout** | Finds things in the code and on the web, answers with the lines that prove it | Small and fast | Never |
| **Planner** | Thinks a large change through and returns steps, risks and open questions | One that reasons well | Never |
| **Worker** | Writes code from a clear brief, runs the tests, reports what changed | A good coder for everyday work | Yes |
| **Heavy** | Takes over what others failed at, and bugs that could lose data | The strongest you have | Yes |

A helper without a model does not exist, and the main session does that work itself. Start with Scout: it is the safest
way to try this. You can also ask for one by name: "use the scout to find…", "give this to heavy".

While they work, OpenCode lists them in the conversation. Open one to watch it or to stop it.

## Settings › Reip mods › Reip Routing

- **Models**: one per helper, with its reasoning effort when the model has levels. Search by name or ID; prices are shown when the provider states them.
- **Hands out work**: *when it pays off* (large searches and changes; small jobs stay), *whenever it can*, or *only when I ask*.
- **Asks before Heavy**: a permission question at every start. If you accept permissions automatically, it starts without one.
- **Model routing** on or off. Switched off, the helpers disappear and better coding stays.

## Better coding

OpenCode 2 tells the model two sentences about writing code, shows it no errors after an edit, and lets it finish without a
check. **Settings › Reip mods › Reip Routing** lists what this mod adds. Each part can be switched off:

| Part | What it does |
| --- | --- |
| **Working rules** | Six short rules in place of those two sentences: read first, fix the cause and add nothing extra, no script files for one use, try it the way you will, leave your changes alone, say what is unchecked. The model also reads what each connected MCP server can do. OpenCode shows it only their names, and models such as DeepSeek then forget them |
| **Less useless text** | Hides OpenCode's image and video tools, about 1,000 tokens in every request, and the skills Claude.ai copies to `~/.claude/skills/synced`, up to 3,000 more: most of those need tools only the Claude app has. You can still start one with `/name`. Switch this off to create images |
| **Hints while it works** | After an edit the agent sees new syntax errors in JS, TS, Python, JSON, YAML and TOML. The third identical failure gets a hint to step back, the sixth round of looking at a screen and clicking by hand a hint to write a script for it |
| **Checks at the end** | Nothing has shown yet that the changed code works, or the agent has not seen a changed look? It is asked once to try it the way you will, with the commands your project has. Installing, deleting or printing a file is no check |

On Windows, PowerShell and Python also write UTF-8, so the agent reads ż and é instead of rubbish.

**What we measured:** an earlier version solved 17 of 19 small tasks with DeepSeek V4.1 Flash, OpenCode alone 16 of 19. That is
no measurable difference: the model already tested its own work. With the current version the first request took 12,600
tokens instead of 18,200 on a computer that has those skills from Claude.ai, and every following one is smaller by as much.
When a provider passed on a tool call as plain words, OpenCode alone stopped in the middle; with the mod the work was
finished. Long and difficult work is not measured yet.

## What it costs

Helpers use **extra** tokens. In our tests a scout started with about 3,000 tokens and a worker with about 18,000, nearly
as much as a new conversation. The rules for the main session add under 1,000 tokens to its requests.

Whether that pays off depends on the work and on the prices. Published measurements go both ways:
[Anthropic](https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence) reports about a
third less cost on work larger than one context, but also fewer solved coding tasks with a small model as the worker.
[Another study](https://arxiv.org/html/2611.33893) saw 1.7 times the cost for parallel helpers on whole projects. With an
expensive main model and a cheap scout you have the best chances. When the main model is already cheap, helpers mostly add cost.

**A helper keeps working, and costing, after you press Esc or close the window.** Open its conversation to stop it.

## Good to know

- **Your choice is enforced.** A helper runs on the model from the settings even when the main session asks for another one. A change also reaches a helper that gets a follow-up. When a model is gone, nothing replaces it silently: the main session tells you and does the work itself.
- **Scout and Planner can only read**: files, searches and web pages. No edits, commands or MCP tools, and nothing is sent to a page, also when your configuration allows everything. Plan mode cannot start Worker or Heavy. Helpers cannot start other helpers.
- OpenCode's own `explore` and `general` step back while Scout and Worker have a model, and return when you switch routing off. Helpers that work at that moment stop.
- Your permission rules apply to the helpers too. If you already have an agent called `scout`, `planner`, `worker` or `heavy`, its prompt stays, but once you pick a model for it here, that model and the limits above apply.
- **How well work is handed out depends on the main model.** It is asked, not forced. Claude Opus 5.6 and Sonnet 5.6 handed over a change in eight files and kept a typo and a quick lookup to themselves. Claude Haiku 5.5 handed over such a change two times out of three.
- **The syntax check reads, it runs nothing of yours.** Python files are parsed by the Python on your PATH, everything else inside OpenCode. Type errors are not covered: for those the agent runs your project's own check.
- A model whose limits you set in your own configuration keeps them. Models with a smaller window are summarised earlier than the number you chose, and `compaction.buffer` in your configuration shifts the point.
- **Privacy:** the mod itself sends nothing anywhere. A helper sends its brief and the files it reads to the provider of the model you picked for it.
- Tested on Windows 11 with OpenCode 2.7.0 and models from OpenRouter. Not tested on macOS and Linux.
- OpenCode's plugin API for the desktop app is still experimental, so a future release can break something.

## Development

```sh
npm install --ignore-scripts
npm run check && npm test
```

`src` runs in OpenCode's server, `gui` in the window. `opencode-desktop --plugin-dir gui --plugin-hot` reloads the window part as you edit.

MIT
