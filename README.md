# opencode-routing

The right model for each job in [OpenCode](https://opencode.ai). Your main session plans, decides and checks. It hands
searching, planning, coding and the hard problems to helpers, each on a model **you** picked. It also makes the agent
itself [code better](#better-coding), with or without helpers. [Wersja polska](README.pl.md)

![The map: who does what, on which model](docs/routing.png)

## In the desktop app

- **When a conversation is summarised:** open the Context panel. The button above it shows the number of tokens; click it to pick another one. It applies to all conversations. OpenCode's own figures in the panel follow with the next message.
- Better coding and the helpers' models are in **Settings › Routing** (`/routing` or `/coding`). They share their settings with the terminal.

On the first start OpenCode asks whether to enable the plugin and lists what it may do. The desktop plugin API is still experimental, so a future release can break this part.

## Install

Requires OpenCode 2.6.7 or newer.

```sh
opencode plugin add github:melunko/opencode-routing
```

Restart OpenCode. Better coding works at once. For helpers, type `/routing` and pick a model for at least one of them; the
mod never picks a model for you. No helpers wanted? Switch off **Model routing**, the first row in `/routing`.

## The helpers

| Helper | What it does | Model to pick | Changes files |
| --- | --- | --- | --- |
| **Scout** | Finds things in the code and on the web, answers with the lines that prove it | Small and fast | Never |
| **Planner** | Thinks a large change through and returns steps, risks and open questions | One that reasons well | Never |
| **Worker** | Writes code from a clear brief, runs the tests, reports what changed | A good coder for everyday work | Yes |
| **Heavy** | Takes over what others failed at, and bugs that could lose data | The strongest you have | Yes |

A helper without a model does not exist, and the main session does that work itself. Start with Scout: it is the safest
way to try this. You can also ask for one by name: "use the scout to find…", "give this to heavy".

While helpers work, you see which model does what. Click a row to watch, or stop it:

```
→ Scout · DeepSeek V4.1 Flash · Find settings normalization  ■ stop
→ Worker · Claude Haiku 5.5 · medium · Add the id check  ■ stop
```

## `/routing`

- **Models**: one per helper, with its reasoning effort when the model has levels. Search by name, provider or ID; prices are shown when the provider states them. The first row opens OpenCode's own list for the main session.
- **In this conversation**: how often each helper worked and what it cost.
- **Hands out work**: *when it pays off* (large searches and changes; small jobs stay), *whenever it can*, or *only when I ask*.
- **Asks before Heavy**: a permission question at every start. If you accept permissions automatically, it starts without one.
- **Model routing** on or off. Switched off, the helpers disappear and better coding stays.
- **Better coding**, and the language, English or Polish.

## Better coding

OpenCode 2 tells the model two sentences about writing code, shows it no errors after an edit, and lets it finish without a
check. `/coding` lists what this mod adds. Each part can be switched off:

| Part | What it does |
| --- | --- |
| **Working rules** | Five short rules in place of those two sentences: read first, fix the cause, add nothing extra, run it, leave the user's changes alone |
| **No images, no video** | Hides OpenCode's image and video tools, about 1,000 tokens in every request. Switch this off to create images |
| **Errors at once** | After an edit the agent sees new syntax errors in JS, TS, Python, JSON, YAML and TOML. The third identical failure gets a hint to step back |
| **Checks at the end** | Code changed and nothing ran since? The agent is asked once to check it, with the commands your project has |
| **Shorter memory** | You choose at how many tokens a conversation is summarised (compact): 170,000 at first, any number from 50,000, or as OpenCode does it, at 85% of the window. Less is cheaper, but details can get lost |

**What we measured:** in 38 runs on eight small tasks with DeepSeek V4.1 Flash, 17 of 19 were solved with this mod and 16 of 19
without it. That is no measurable difference: the model already tested its own work. Each request was about 13% smaller.
Long and difficult work is not measured yet.

## What it costs

Helpers use **extra** tokens. In our tests a scout started with about 3,000 tokens and a worker with about 18,000, nearly
as much as a new conversation. The rules for the main session add under 1,000 tokens to its requests.

Whether that pays off depends on the work and on the prices. Published measurements go both ways:
[Anthropic](https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence) reports about a
third less cost on work larger than one context, but also fewer solved coding tasks with a small model as the worker.
[Another study](https://arxiv.org/html/2611.33893) saw 1.7 times the cost for parallel helpers on whole projects. With an
expensive main model and a cheap scout you have the best chances. When the main model is already cheap, helpers mostly add cost.

**A helper keeps working, and costing, after you press Esc or close the window.** Use *stop* in its row.

## Good to know

- **Your choice is enforced.** A helper runs on the model from `/routing` even when the main session asks for another one. A change also reaches a helper that gets a follow-up. When a model is gone, nothing replaces it silently: the main session tells you and does the work itself.
- **Scout and Planner can only read**: files, searches and web pages. No edits, commands or MCP tools, also when your configuration allows everything. Plan mode cannot start Worker or Heavy. Helpers cannot start other helpers.
- OpenCode's own `explore` and `general` step back while Scout and Worker have a model, and return when you switch routing off. Helpers that work at that moment stop.
- Your permission rules apply to the helpers too. If you already have an agent called `scout`, `planner`, `worker` or `heavy`, its prompt stays, but once you pick a model for it here, that model and the limits above apply.
- **How well work is handed out depends on the main model.** It is asked, not forced. Claude Opus 5.6 and Sonnet 5.6 handed over a change in eight files and kept a typo and a quick lookup to themselves. Claude Haiku 5.5 handed over such a change two times out of three.
- **The syntax check reads, it runs nothing of yours.** Python files are parsed by the Python on your PATH, everything else inside OpenCode. Type errors are not covered: for those the agent runs your project's own check.
- A model whose limits you set in your own configuration keeps them; shorter memory leaves it alone. Models with a smaller window are summarised earlier than the number you chose, and `compaction.buffer` in your configuration shifts the point.
- **Privacy:** the mod itself sends nothing anywhere. A helper sends its brief and the files it reads to the provider of the model you picked for it.
- Tested on Windows 11 with OpenCode 2.6.7 and models from OpenRouter. Not tested on macOS and Linux.

Uninstall: `opencode plugin remove github:melunko/opencode-routing`

## Development

```sh
npm install --ignore-scripts
npm run check && npm test
```

MIT
