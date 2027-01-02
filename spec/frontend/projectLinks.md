# Project page links

PRD section 7 (operator decision, 16 November 2026): a project page shows
the network of each recorded vault, with its payout asset when known, the
project's website and its X account, each only when present. Sources at
Slop development `df21e37b7`: `src/lib/project-links.ts:128–175`
(`projectChains`, `websiteLabel`) and `src/App.tsx:1399–1450`. Owners set or
clear the website and X account as presentation links (`links.website`,
`links.x`) in an immutable owner revision, not material terms; that revision
is the [project](../backend/projects.md) record's.

## Story: See where a project's money and links live

### The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present

The recorded vaults are the monthly pool's deployments, then the private
bounty's settlement deployments, in that order. Each deployment arrives with
its network's display name (a test network named "<name> testnet") and its
asset symbol, empty when Slop does not know it. A network is listed once, at
its first deployment; two vaults on it with different symbols show none. No
recorded vault lists no network. The website shows as its host and path
without the scheme or a leading `www.`.

```quint
type VaultNetwork = { network: str, symbol: str }
type ProjectLinks = { website: str, xAccount: str }
pure def withNetwork(networks: List[VaultNetwork], incoming: VaultNetwork): List[VaultNetwork] =
  if (networks.some(entry => entry.network == incoming.network))
    networks.listMap(entry => if (entry.network == incoming.network and entry.symbol != incoming.symbol) { ...entry, symbol: "" } else entry)
  else networks.append(incoming)
pure def projectNetworks(deployments: List[VaultNetwork]): List[VaultNetwork] =
  deployments.foldl(List(), (networks, incoming) => withNetwork(networks, incoming))
pure def showsWebsite(links: ProjectLinks): bool = links.website != ""
pure def showsXAccount(links: ProjectLinks): bool = links.xAccount != ""
pure def lawNoVaultNoNetwork(deployments: List[VaultNetwork]): bool =
  deployments.length() == 0 implies projectNetworks(deployments).length() == 0
pure def lawEachNetworkOnce(deployments: List[VaultNetwork]): bool =
  val networks = projectNetworks(deployments)
  networks.every(entry => networks.select(other => other.network == entry.network).length() == 1)
pure def lawEveryVaultNetworkListed(deployments: List[VaultNetwork]): bool =
  val networks = projectNetworks(deployments)
  deployments.every(deployment => networks.some(entry => entry.network == deployment.network))
pure def lawDisagreeingSymbolsShowNone(firstVault: VaultNetwork, secondVault: VaultNetwork): bool =
  (firstVault.network == secondVault.network and firstVault.symbol != secondVault.symbol)
    implies projectNetworks(List(firstVault, secondVault)) == List({ ...firstVault, symbol: "" })
pure val ethereumUsdc: VaultNetwork = { network: "Ethereum", symbol: "USDC" }
pure val deploymentsValues = Set(List(), List(ethereumUsdc, { network: "Base", symbol: "" }),
  List(ethereumUsdc, { ...ethereumUsdc, symbol: "USDT" }, ethereumUsdc))
pure val firstVaultValues = Set(ethereumUsdc)
pure val secondVaultValues = Set(ethereumUsdc, { ...ethereumUsdc, symbol: "" }, { network: "Base", symbol: "USDC" })
pure val linksValues = Set({ website: "", xAccount: "" }, { website: "https://example.org", xAccount: "example" })
```

### An owner website is accepted only as a public https address whose hostname fits DNS

When an owner enters a website in project setup or an owner revision
(`links.website`), leading and trailing whitespace is removed and an empty
entry clears the website. An entry with no scheme, or a bare host and port,
gains `https://`. The normalized address is accepted only when its scheme is
`https:`, its length is at most 500 characters, its hostname is at most 253
characters (the DNS name length limit) with at least one dot and no empty
label, and it has no credentials, no `#` section, no whitespace and no
non-public IPv4 address. An entry outside those limits is refused with an
error and is not saved: project setup stays on the form and an owner revision
keeps the previously published `links.website` ([owner revisions](../backend/projects.md),
"Owner revisions publish at once against the expected revision"). A refused
entry can be replaced by a valid one and saved in the same flow.

```quint
pure val maxWebsiteAddressChars = 500
pure val maxWebsiteHostnameChars = 253
pure def websiteInputAccepted(httpsScheme: bool, addressChars: int, hostnameChars: int, hasDot: bool, emptyLabels: int, extraRefusal: bool): bool =
  httpsScheme and addressChars <= maxWebsiteAddressChars and hostnameChars <= maxWebsiteHostnameChars
    and hasDot and emptyLabels == 0 and not(extraRefusal)
pure def lawWebsiteOverDnsHostnameLimitIsRefused(httpsScheme: bool, addressChars: int, hostnameChars: int, hasDot: bool, emptyLabels: int, extraRefusal: bool): bool =
  (hostnameChars > maxWebsiteHostnameChars) implies not(websiteInputAccepted(httpsScheme, addressChars, hostnameChars, hasDot, emptyLabels, extraRefusal))
pure def lawWebsiteAtDnsHostnameLimitIsAcceptedWhenOtherChecksPass(httpsScheme: bool, addressChars: int, hasDot: bool, extraRefusal: bool): bool =
  websiteInputAccepted(httpsScheme, addressChars, maxWebsiteHostnameChars, hasDot, 0, extraRefusal) iff (httpsScheme and addressChars <= maxWebsiteAddressChars and hasDot and not(extraRefusal))
pure val addressCharsValues = Set(1, 499, 500, 501)
pure val hostnameCharsValues = Set(9, 253, 254, 257)
pure val emptyLabelsValues = Set(0, 1)
```
