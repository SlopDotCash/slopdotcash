lemma gasWithMargin_ensures(estimate: int)
  requires (estimate >= 0)
  ensures ((gasWithMargin(estimate) * 10) <= (estimate * 12))
  ensures ((estimate * 12) < ((gasWithMargin(estimate) + 1) * 10))
{
  assert JSTruncDiv((estimate * 12), 10) == (estimate * 12) / 10;
  assert estimate * 12 == ((estimate * 12) / 10) * 10 + (estimate * 12) % 10;
}
