---
summary: When a customer pays, the web shop sends the order to the API. The API saves it, takes the payment and keeps track of the order until it is shipped.
---

# Architecture

![Overview of the services](img/overview.svg)

The API is a single Node service in front of a Postgres database.

```mermaid
flowchart LR
  web[Web shop] -->|REST| api[Shop API]
  api --> db[(Postgres)]
  api --> pay[Payment provider]
```

## Order states

```mermaid
stateDiagram-v2
  [*] --> Created
  Created --> Paid
  Paid --> Shipped
  Created --> Cancelled
```

| State | Meaning |
| --- | --- |
| Created | The customer has placed the order |
| Paid | Payment was confirmed |
| Shipped | The parcel has left the warehouse |

See the [setup guide](guides/local-setup.md) to run it.
