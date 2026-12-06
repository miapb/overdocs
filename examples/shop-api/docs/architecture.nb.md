---
summary: Når en kunde betaler, sender nettbutikken ordren til API-et. API-et lagrer den, tar betalingen og følger ordren til den er sendt.
---

# Arkitektur

![Oversikt over tjenestene](img/overview.svg)

API-et er én Node-tjeneste foran en Postgres-database.

```mermaid
flowchart LR
  web[Nettbutikk] -->|REST| api[Shop API]
  api --> db[(Postgres)]
```

## Ordretilstander

En ordre går fra *opprettet* til *betalt* til *sendt*.

Se [oppsettsguiden](guides/local-setup.md).
