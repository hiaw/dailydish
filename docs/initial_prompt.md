DailyDish: private culinary and nutrition assistant

1. The Core Concept
   This business provides every user with a dedicated, hyper-personalized AI agent (powered by ZeroClaw) that acts as their private culinary and nutrition assistant. By eliminating the daily "what's for dinner" decision fatigue, tracking kitchen inventory to reduce food waste, and curating meals to hit specific health goals, the service transforms the kitchen from a source of stress into a seamless, automated system.

Dream Outcome (High): A perfectly organized kitchen, hitting macro/weight-loss goals effortlessly, and buying back 5+ hours a week of planning and stressing.

Time Delay (Low): Within 10 minutes of signing up, the AI sends the first curated grocery list.

3. Target Audience Avatars

The Overwhelmed Working Parent: Has zero time at 5 PM. Hates the guilt of feeding kids processed food or takeout. Needs extreme simplicity.

The Fitness & Macro Optimizer: Wants to hit exact protein/calorie goals but hates spending Sunday afternoons meal-prepping and doing math.

The Eco-Conscious Optimizer: Hates throwing away moldy produce. Wants a system to ensure every ingredient is utilized efficiently.

7. Brand Identity & Naming Strategy: The "Personal Health Assistant"

The tone should be premium, supportive, and precise.

"Let your assistant plan dinner,"

C. Cultural & Culinary Localization

Onboarding Context: During sign-up, ask for the user's location and dietary culture preferences (e.g., "Mediterranean," "South Asian," "Standard American," "Halal").

System Prompt Injection: When your API Gateway talks to the user's specific ZeroClaw agent, inject their location into the system prompt:

"You are the personal culinary assistant for a user in Melbourne, Australia. It is currently Summer. Use metric measurements (grams, milliliters). Prioritize local, seasonal ingredients and suggest meals appropriate for hot weather."

The Philosophy: This coach is built to help the user scale their income, build leverage, and maintain the physical energy required to execute. It lives right in your texts, meaning you can't ignore it like a bloated standalone app.

Dashboard:

Login using Oauth, have a way to connect to WhatsApp, set up payment and view payment history. A "Delete account" button that allows user to unsubscribe and delete their account completely. Show a modal with severe warning and says that their account will be deleted in 14 days to give them time to regret. Within the 14 days we'll email them a couple more time to ensure they are sure they want to delete.

1. Core Technology Stack

Identity & Auth: Firebase Authentication

Frontend (Web): NextJS

Control Plane / Orchestrator API: Rust

Agent Framework: ZeroClaw (Rust-based)

Agent Infrastructure: Fly.io

Memory / Storage: Neon Postgresql

Email Communication: Sendgrid

Payments & Global Tax: Lemon Squeezy or Paddle.

2. Architecture Components

A. The Web Frontend & Auth

Your web app allows users to chat with their agent, manually adjust inventory, and view meal plans.

Firebase Auth handles user sign-ups and logins securely.

Upon login, the frontend receives a JWT (JSON Web Token) from Firebase, which it sends to your Central Orchestrator API for all subsequent requests.

B. The Central Orchestrator (Control Plane)

You cannot let the web frontend directly spawn VMs or containers for security reasons. You need a centralized backend API that acts as the traffic cop.

User Provisioning: When a new user signs up, Firebase triggers a webhook to this Orchestrator. The Orchestrator talks to your infrastructure (e.g., the Kubernetes API) and says, "Spin up a new ZeroClaw container for User_123."

Routing: When User_123 sends a message via the web UI, the Orchestrator receives it, identifies the user, and forwards the message to User_123's specific ZeroClaw instance gateway.

C. The Agent Infrastructure (Auto-Spawn & Auto-Recover)

Instead of running one full VM per user (which is expensive and slow), you will run a cluster of VMs (nodes). On top of these VMs, you run Docker containers, managed by an orchestrator like Kubernetes or AWS ECS.

Auto-Spawn: Your Control Plane instructs Kubernetes to deploy a new "Pod" (container). The container image contains the ZeroClaw binary and your base configuration. Startup time will be near-instant (milliseconds).

Auto-Recover: If a VM crashes, Kubernetes automatically detects that the ZeroClaw containers running on it have died. It immediately reschedules and restarts those containers on a healthy VM in your cluster.

D. Persistent Memory (The SQLite Challenge)

ZeroClaw uses Postgresql for hybrid memory (vector + keyword search).

When User_123's agent spawns, it is configured to write its files to the fly volume. If the agent crashes and restarts on a completely different VM, it simply reconnects to that same network path and instantly remembers the user's entire fridge inventory and preferences.

E. Email & Scheduling

ZeroClaw supports external tooling and integrations.

Sending Emails: You will equip your ZeroClaw instances with a custom tool (a simple script or HTTP request configuration) that allows them to call the SendGrid API.

Automation: You can use ZeroClaw's internal scheduler, or more reliably, use a central Cron job in your Orchestrator that pings every user's agent gateway at 6:00 AM saying: System Prompt: "It is 6 AM. Review the user's inventory and generate today's meal plan. Email it to them."

3. ZeroClaw Configuration (The Guardrails)
   To ensure the agent only acts as a meal prep and inventory expert, you will rely on ZeroClaw's security and system prompts.
   When spawning a new agent, you inject a specific config.toml and identity.md, soul.md, agents.md and some skills

System Prompt (Identity): You are a strict, expert culinary and kitchen management AI. Your ONLY purpose is to manage the user's fridge, freezer, and pantry, and to provide meal plans. If the user asks you about programming, politics, or anything outside of food, politely decline and redirect the conversation back to their kitchen inventory.

Tool Allowlists: ZeroClaw has strict sandboxing. You will only grant the agent access to the "Cron Tool" "Email Tool" and the "Memory Tool". It will have zero access to the broader internet or the VM's file system, preventing prompt injection attacks from hijacking the server.

Monorepo Structure & IaC Strategy

Yes, you should absolutely use a Monorepo. It keeps your frontend, backend, agent configurations, and infrastructure code in sync. Use Nx to help manage the monorepo.

1. The Folder Structure

dailydish/
│
├── apps/
│ ├── web/ # React Frontend (Deployed to Firebase Hosting)
│ │ ├── src/ # Marketing page, Landing page, Dashboard, Login
│ │ └── firebase.json # Firebase hosting config
│ │
│ ├── api-gateway/ # Node.js Express App (Deployed to Fly.io - Public)
│ │ ├── src/ # JWT validation, Proxy logic, Fly Machines API calls
│ │ └── fly.toml # Fly config (Public IP enabled)
│ │
│ └── agent-image/ # The ZeroClaw Docker Setup (Deployed to Fly.io - Private)
│ ├── Dockerfile # Pulls the ZeroClaw rust binary
│ ├── config.toml # The strict "Expert" guardrail prompts
│ └── fly.toml # Fly config (NO public IP, internal network only)
│
├── infrastructure/ # Pulumi Code
│ ├── index.ts # Pulumi TypeScript file
│ └── Pulumi.yaml # Defines the base cloud resources
│
└── package.json # Root workspace manager (bun)

1. The Secure Network Topology

A. The Public Layer (Firebase & Gateway)

Frontend (Firebase Hosting): Your React app lives here. It handles the UI and user login via Firebase Auth.

API Gateway (Fly.io Public App): This is a single, lightweight server (e.g., Rust) hosted on Fly.io. This is the ONLY backend component that has a public IP address.

B. The Private Layer (ZeroClaw Agents on Fly.io)

Fly.io provides a built-in private WireGuard network (IPv6). When you spin up a ZeroClaw agent on Fly.io, you configure it to have no public services.

It gets an internal address like: user-123-agent.internal.

Hackers on the public internet literally cannot route packets to these agents. They are invisible.

3. Creating Agents on the Fly (The Fly Machines API)

You asked about using Terraform/Pulumi to spin up services. Here is a crucial distinction in modern cloud architecture:

Static Infrastructure (Use Terraform/Pulumi): You use IaC to set up your Firebase project, DNS records, Fly.io organization, and deploy your API Gateway.

Dynamic Infrastructure (Use Fly Machines API): You do not run Terraform every time a new user signs up (it's too slow and state files get messy). Instead, when a user signs up on Firebase, a webhook hits your API Gateway. Your API Gateway makes a fast REST API call to the Fly Machines API saying: "Spawn a new micro-VM using the ZeroClaw docker image, attach a 1GB volume, and name it agent-user_123."

4. Step-by-Step Workflows

Scenario 1: User Onboarding

User signs up on your website via Firebase and pay through lemon Squeezy.

The Orchestrator receives the new user event.

Orchestrator creates a folder on the network drive: /efs/user_999/.

Orchestrator tells Kubernetes: "Deploy a ZeroClaw container, mount /efs/user_999/, and load the Chef-Identity config."

Within milliseconds, the agent is alive. It sends a welcome email: "Hi! What's currently in your fridge?"

Scenario 2: Weekly Shopping List

It's Friday at 5:00 PM. The central Orchestrator sends a broadcast ping to all active ZeroClaw agents.

User_999's agent wakes up, queries its postgresql memory: "User likes chicken, has no rice left, and the milk expires tomorrow."

The agent formulates a shopping list for the upcoming week based on their learned habits.

The agent uses the SendGrid API tool to email the user.

Scenario 3: Real-time Web Interaction

User is at the grocery store on their phone (Web UI). They type: "I just bought 3 lbs of ground beef and a bag of potatoes."

Request goes Web UI -> Orchestrator -> User_999's ZeroClaw instance.

The agent processes this, updates its SQLite database (hybrid search will now know beef and potatoes are in stock).

Agent replies to the web UI: "Got it! I've added those to the fridge inventory. Would you like a Shepherd's Pie recipe for dinner tonight to use them up?"
