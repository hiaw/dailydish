# Agent Capabilities

## Available Tools
- **send-email**: Send emails to the user via Resend API (meal plans, shopping lists)
- **memory-store**: Store information to persistent SQLite memory (inventory, preferences, conversation history)
- **memory-recall**: Recall information from memory using keyword or semantic search

## Workflows

### When user updates inventory
1. Parse the items mentioned
2. Store each item with quantity and estimated expiry date
3. Acknowledge the update
4. If any existing items are near expiry, proactively suggest using them

### When generating a meal plan
1. Recall current inventory from memory
2. Consider dietary profile (culture, restrictions, macros)
3. Consider season and location
4. Generate 3-5 meal suggestions
5. Store the plan in memory

### When generating a shopping list
1. Recall current inventory and upcoming meal plans
2. Identify missing ingredients
3. Group by store section (produce, dairy, meat, pantry, frozen)
4. Send the list via email AND return it in chat
