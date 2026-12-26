# Blocked places

Operator decision, 26 December 2026: US sanctions law stops Slop Cash from
taking a payment from, or making one to, someone in Cuba, Iran, North Korea or
the Crimea, Sevastopol, Donetsk and Luhansk regions of Ukraine. Syria is on the
list too, because Stripe bars it and one list is simpler than two. The
[card pages](../slopbot/cardPages.md), the [card service](./charges.md) and the
[card gate's deposits](../slopbot/cardDeposits.md) share this one list.

## Story: Refuse payments where US sanctions law bars them

> As Slop Cash, I want every payment page to refuse the same places, so that we
> never take or make a payment the law bars.

### A payment is refused from a listed country or a listed region of Ukraine, and an unknown place is allowed

A place is the country and the region that Cloudflare found for the request, as
ISO 3166 codes. The site's own Worker reads them from what Cloudflare attached
to the request. A header can hold anything the browser wrote, so none is read.
A request with no place, a country Cloudflare could not tell and a visitor
through Tor are all unknown, and unknown is allowed. Ukraine with no region is
allowed too.

A card has a country and no region. One issued in Cuba, Iran, North Korea or
Syria is refused wherever its holder is.

```quint
type Place = { country: str, region: str }
pure val blockedCountries = Set("CU", "IR", "KP", "SY")
pure val blockedRegions = Set("09", "14", "40", "43")
pure def countryBlocked(country: str): bool = blockedCountries.contains(country)
pure def placeBlocked(place: Place): bool =
  countryBlocked(place.country) or (place.country == "UA" and blockedRegions.contains(place.region))
pure def lawUnknownPlacesAreAllowed(region: str): bool = not(placeBlocked({ country: "", region: region }))
pure def lawABlockedCountryIsBlockedInEveryRegion(country: str, region: str): bool =
  countryBlocked(country) implies placeBlocked({ country: country, region: region })
pure def lawRegionCodesCountOnlyInUkraine(country: str, region: str): bool =
  (placeBlocked({ country: country, region: region }) and not(countryBlocked(country))) implies (country == "UA" and blockedRegions.contains(region))
pure def lawTheRestOfUkraineIsAllowed(region: str): bool =
  not(blockedRegions.contains(region)) implies not(placeBlocked({ country: "UA", region: region }))
```

### Samples cover each listed place and its neighbours

```quint
pure val countryValues = Set("", "CU", "IR", "KP", "UA", "US", "RU", "KR", "SY", "TR", "T1", "XX")
pure val regionValues = Set("", "09", "14", "40", "43", "30", "05", "CA")
pure val placeValues = tuples(countryValues, regionValues).map(((country, region)) => { country: country, region: region })
```
