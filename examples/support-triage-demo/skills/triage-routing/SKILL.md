---
name: triage-routing
description: Route incoming support tickets to the correct specialist based on category, urgency, and customer tier.
metadata:
  semver: 0.1.0
---

# Triage Routing

## When to use
Use this skill when processing incoming support tickets that need classification and routing.

## Inputs needed
- Ticket subject line and body
- Customer tier (if available)
- Previous ticket history (if available)

## Steps

1. **Read the ticket** — Parse subject and body to understand the customer's issue.
2. **Classify category** — Determine the primary category:
   - `billing` — Payment, invoicing, refund, pricing issues
   - `technical` — Bugs, errors, downtime, integration issues
   - `account` — Login, access, permissions, account changes
   - `feature` — Feature requests, enhancement suggestions
   - `general` — Anything that does not fit the above
3. **Assess urgency** — Rate urgency from 1 (low) to 5 (critical):
   - 5: Production down, data loss, security breach
   - 4: Major feature broken, blocking work
   - 3: Important but workaround exists
   - 2: Minor issue, cosmetic
   - 1: Question or general inquiry
4. **Check customer tier** — If enterprise or VIP, increase urgency by 1 (max 5).
5. **Route the ticket** — Use the ticketing tool to assign:
   - `billing` → billing-specialist queue
   - `technical` urgency ≥ 4 → escalation queue
   - `technical` urgency < 4 → technical-support queue
   - `account` → account-specialist queue
   - `feature` → product-feedback queue
   - `general` → general-support queue
6. **Add triage note** — Use the ticketing tool to add an internal note with:
   - Category classification
   - Urgency rating
   - Routing decision
   - Brief reasoning

## Done when
- Ticket has been assigned to the correct queue
- Internal triage note has been added
- No further action is required from the triage agent
