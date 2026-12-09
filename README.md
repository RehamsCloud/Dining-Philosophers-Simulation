# 🍴 Dining Philosophers Simulator

An interactive, bilingual (English / Arabic) simulation of the classic **Dining Philosophers** problem. It shows how philosophers compete for shared resources (forks), how a **deadlock** forms, and how it can be prevented using **Resource Ordering**.

Built with plain **HTML, CSS and JavaScript**. No frameworks, no build step.

> Operating Systems course project &middot; Deadlocks (Chapter 8)

**Live demo:** https://rehamscloud.github.io/Dining-Philosophers-Simulation/

---

## About the Problem

Five philosophers sit around a circular table. Between each pair of neighbors lies one fork, so there are five forks in total. A philosopher needs **both** adjacent forks to eat.

- Philosophers are named **P1 to P5** and forks **F1 to F5**.
- **F1** lies between P1 and P2, continuing clockwise, with **F5** between P5 and P1.
- In operating-system terms, philosophers are *threads* and forks are *shared resources*.

Each philosopher is always in one of three states:

| State | Meaning |
| --- | --- |
| **Thinking** | Does not need any fork. |
| **Hungry** | Wants to eat and is trying to get both forks. |
| **Eating** | Holds both forks. Releases them when finished. |

## Scenarios

### 1. Circular Wait (deadlock)

Every philosopher picks up the **left fork first**, then asks for the right one. If all five become hungry at the same time, each holds one fork and waits for the fork held by a neighbor. Nobody can proceed, and the simulation detects and highlights the **deadlock**.

### 2. Resource Ordering (prevention)

The forks are numbered and every philosopher always picks up the **lower-numbered fork first**. This breaks the circular wait, so a deadlock can never form and every philosopher eventually eats.

### The four deadlock conditions

A deadlock is only possible when all four hold at once:

1. **Mutual exclusion**: a fork can be used by one philosopher at a time.
2. **Hold and wait**: a philosopher keeps one fork while waiting for the other.
3. **No preemption**: a fork cannot be taken away from its holder.
4. **Circular wait**: a closed chain of philosophers each waits for the next.

Resource Ordering prevents the fourth condition.

## Features

- Two scenarios: **Circular Wait** and **Resource Ordering**
- Playback controls: **Start, Pause, Step, Reset**
- **Speed control** from 0.5x to 2x
- Live visual states for philosophers and forks, including the fork holder badge
- Clear **deadlock indicators** (red ring, symbol and text, not color alone)
- **Event Log** with every request, allocation, wait and release
- **English and Arabic** interface with full right-to-left support
- Responsive layout for desktop, tablet and mobile
- Accessibility support: labelled controls, live log announcements, keyboard focus styles

## Project Structure

```
.
├── index.html        # Page structure and bilingual content
├── style.css         # Layout, visual states and responsive design
├── simulation.js     # Simulation engine (logic only, no DOM access)
├── interaction.js    # Connects the UI to the engine
└── README.md
```

## Run Locally

No installation is needed. Download or clone the repository and open `index.html` in a browser.

```bash
git clone https://github.com/<username>/<repository-name>.git
cd <repository-name>
# then open index.html in your browser
```

Or serve it locally:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Simulation Engine (`simulation.js`)

The engine is independent from the interface and can be tested on its own. It advances one step at a time, and each philosopher performs at most one action per step.

```js
const sim = new DiningPhilosophers.DiningSimulation({
  scenario: 'circular-wait',   // or 'resource-ordering'
  language: 'en'               // or 'ar'
});

const snapshot = sim.step();   // run one step
sim.reset();                   // back to the initial state
sim.setScenario('resource-ordering');
sim.setLanguage('ar');
```

| Method | Description |
| --- | --- |
| `step()` | Runs one step and returns a snapshot of the system. |
| `reset()` | Restores the initial state (scenario and language are kept). |
| `setScenario(value)` | Switches scenario and resets the simulation. |
| `setLanguage(lang)` | Changes the language of event messages (`en` or `ar`). |
| `getSnapshot()` | Returns philosophers, forks, system status and wait-for graph. |
| `getEvents()` | Returns the full event log in the current language. |

Deadlock detection looks for a cycle in the wait-for graph. Since each fork is a single resource, a cycle means a real deadlock.

### Run the engine tests

Requires [Node.js](https://nodejs.org/).

```bash
node simulation.js
```

The built-in self-tests cover state transitions, fork allocation and release, mutual exclusion, deadlock detection in *Circular Wait*, deadlock-free behavior in *Resource Ordering*, reset, and English/Arabic messages.

## Team

| Team Member | Role | Responsibilities |
| --- | --- | --- |
| **Marwah Almehmadi** | UI & Frontend Development | Designing and developing the interface using HTML and CSS, preparing Arabic and English interface content, improving visual elements, and documenting frontend modifications. |
| **Rehma Wan Deraman** | Simulation Logic Development | Implementing philosopher states, fork allocation and release, deadlock detection, and deadlock prevention using the Resource Ordering method. |
| **Roaa Alturkistani** | Interaction, Integration & Testing | Connecting the frontend to the simulation logic, implementing interactive controls, updating visual states, displaying event logs, and testing the integrated simulation. |

## Course Information
- **Course:** Operating Systems
- **University:** Umm Al-Qura University
- **Instructor:** Dr. Maryam Alsolami
