# Concept: Network Troubleshooting Game

A web-based educational game built with React and TypeScript, inspired by Cisco Packet Tracer. The player is given an existing network in which something is broken, along with a list of symptoms/tasks in the top-right corner (for example, “PC1 cannot connect to the server”). The player must identify the cause of the problem. Devices cannot be added or removed; the player can only configure the existing ones.

---

##  Project Structure

The architecture follows Feature-Sliced Design (FSD).

src/
  app/        — initialization, providers, routing
  pages/      — menu, level, result
  widgets/    — workspace, terminal-window, device-config-window, hud
  features/   — terminal (xterm.js), commands, device-config, hints, action-log, scoring, level-completion
  entities/   — device, interface, link, level, network
  shared/     — ui, lib (IP utilities, command parser), config, assets (device models)


FSD rule: a layer may only import from layers below it (`pages → widgets → features → entities → shared`).

Stack: Vite, React, TypeScript, xterm.js (terminal), react-rnd (for moving devices), react-router(for moving to levels(pages)).


##  Network Model

A level stores a list of devices, their positions, settings, interfaces, and connections between interfaces. Based on this data (IP address, subnet mask, gateway, DNS, VLAN, port status), the simulator determines whether devices can communicate with one another.

The game state stores a copy of the current level's network. The player modifies this copy, while the original level data remains unchanged.

---

##  Simulation Logic

### Connectivity Between Devices

The simulator determines packet delivery according to the same rules used by real networks.

Commands display only what a real operating system would output (`Reply from ...`, `Request timed out.`, `Destination host unreachable.`). The player must find the cause on their own.

### Level Completion

A task (symptom) is considered solved when its conditions are met — that is, when the faulty settings have been corrected (for example, a port is enabled, the subnet mask is `255.255.255.0`, or the gateway is `192.168.1.1`).

The level is completed when all tasks have been solved. Conditions are checked after every settings change.

## Page routing

- for traveling between levels and menu use react-router

##  Terminal

- Implementation: xterm.js.
- PCs, switches, routers, and servers all have terminals.
- terminal window design would be inspainspired by Windows window design
- Double-clicking a device opens its terminal.
- terminal is dragable and resizable component like a window in OS(use for this react-rnd).
- its should have tab autocomplete like in other terminals
- The terminal works with the current level's network: commands read and modify its state. The command parser is a separate module in `shared/lib`.

### PC Commands

- `help` — list of commands
- `ipconfig` / `ipconfig /all` — IP address, subnet mask, gateway, DNS
- `ping <ip | name>`
- `nslookup <name>`
- `tracert <ip>` (if possible)

### Switch and Router Configuration

Commands in the switch and router CLI (a simplified Cisco-like mode):

- `?` display all commands/parametres
- `enable`, `configure terminal`, `exit`
- `interface <name>`
- `ip address <ip> <mask>`
- `shutdown` / `no shutdown`
- `switchport access vlan <id>`
- `show ip interface brief`, `show vlan brief`, and `show running-config`
- `ping <ip>`

All commands are recorded in the action log. Unknown commands display a clear error message, as they would in a real CLI, and must not crash the game.

---

##  Menu

The menu is a terminal(same what devices have. Also using xterm.js), but there is no command input. The player only selects menu items using the ↑ / ↓ arrow keys and confirms a selection with Enter.

Background is white

There should also be some kind of ASCII artwork, similar to screenFetch in Linux.

cannot be closed

Menu items:

- Select Level — the list of levels is also navigated using the arrow keys. Each level displays its number.
- Settings

Back — `Esc`. The menu is a terminal, just like the device configuration interface.

## Results Screen

The results screen should also look like a terminal, just like the menu.

cannot be closed


##  Gameplay

1. The player opens the website → menu.
2. The player selects a level → network appearance animation.
3. The player sees a list of symptoms/tasks in the top-right corner. The cause is not disclosed.
4. The player tests connectivity between devices, checks their settings, and identifies the cause.
5. The player fixes the settings.
6. Once all tasks are solved, the level is completed.
7. The results screen displays an explanation of the cause, the action log, and a time-based score.

### Taskbar

A panel listing the current level's symptoms/tasks is always visible in the top-right corner. A solved task is marked with a checkmark.

The timer starts after the network appearance animation finishes. During gameplay, a small HUD is also displayed with the timer, a hint button, and an exit-to-menu button.

## UI in game

- on the left top corner - hint button and exit to menu button(`src\shared\assets\`)
- on the right top corner - timer and really basic taskbar with no border, just text.
- that all


##  Levels

At least 8 levels, with increasing difficulty. The table lists each symptom/task and its hidden cause.

| # | Symptom / Task | Hidden Cause | Difficulty |
|---|---|---|---:|
| 1 | PC1 cannot communicate with PC2 | The port on the PC is disabled | 1 |
| 2 | PC1 cannot communicate with PC2 | Incorrect IP address (different subnet) | 1 |
| 3 | PC1 cannot see part of the network | Incorrect subnet mask | 2 |
| 4 | PC1 cannot connect to a server on another network | Gateway is missing or incorrect | 2 |
| 5 | PC1 cannot connect to the server | The switch port is disabled | 3 |
| 6 | PC1 and PC2 connected to the same switch cannot see each other | The switch ports are assigned to different VLANs | 3 |
| 7 | PC1 cannot access the server by name | Incorrect DNS configuration | 4 |
| 8 | PC1 cannot connect to a server on another network | Two errors: incorrect gateway + disabled router interface | 5 |
//all 8 levels suggested by Ai 

On more difficult levels, there may be multiple tasks (for example, two symptoms affecting different PCs).

Optional additions:

- IP address conflict
- Incorrect IP address on a router interface

---

##  Hint System

- A Help button is available on the level panel.
- Each level has several hints, progressing from general to specific:
  1. Which area to investigate
  2. Which command may help
  3. An almost direct indication of the cause
- Hints are displayed near the taskbar.
- Each hint used reduces the final score.
- The `help` command in the terminal displays the list of commands and does not affect the score.

---

##  Action Log

The action log is recorded during gameplay but is shown only after the level is completed, on the results screen.

Each entry includes the time elapsed since the start of the level:

- Commands executed (device, command)


## Scoring

The score depends on the time taken:

```
score = maxScore − (seconds × k) − (hints × penalty)   // minimum: 0
```

The coefficients are configurable for each level.

The results screen displays:

- Time
- Hints used
- Final score

The best score for each level is saved in `localStorage`.

---

## transition Screen

Screen that trigered when entering/exiting level.

When entering level shows tasks.

duration = 4 sec

A white screen with fade-in and fade-out animations.

---

##  Workspace

- White background.
- Movement: hold and drag the middle mouse button.
- Zoom: `Ctrl` + mouse wheel.
- The workspace does not have to be infinite; it just needs to be sufficiently large.
- Implementation: a container using `transform: translate/scale`, with an SVG layer for cables underneath the device layer. //AI suggestion.

---

##  Objects

- Types: PC, server, switch, router. Icons are stored in the `shared/assets` folder.
- Devices can be moved with the mouse. Use the `react-rnd` library for this. Their positions are saved only for the duration of the level.
- Double-clicking a device opens its terminal.
- Devices are connected by cables that transfers data between devices; the set of connections is defined by the level.
- The player cannot add or remove devices or cables.

---

##  Animations

- Level opening: all objects initially appear at the same point, then rapidly spread out to their positions defined by the level (like an “explosion” effect).
- The Hint and Exit to Menu buttons should have animations on hover and click.

---

## Design

- Font: Segoe
- Minimalistic, black and white.

