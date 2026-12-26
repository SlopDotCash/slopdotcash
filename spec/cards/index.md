# Cards

The card service is a Worker of its own. It alone holds the payment provider's
key, and Slopbot and the site hold none. [Slopbot's card gate](../slopbot/cardGate.md)
decides who is asked and records what a maintainer rejected. The
[card service](./charges.md) saves cards, charges what was rejected, gives
money back, records the [project's share](./shares.md) of each charge, and
[pays it out](./payouts.md) once payouts are on. No payment is taken from or made to a [blocked place](./places.md).
