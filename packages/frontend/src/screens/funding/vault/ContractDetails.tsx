// spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient"
import { Address, Disclosure, Status } from "@repo/ui";

export function ContractDetails({ vault, token }: { vault: string; token: string }) {
  return (
    <>
      <Disclosure summary="Contract details">
        <dl className="flex flex-col gap-2 text-sm">
          <div>
            <dt className="text-muted-foreground">Vault</dt>
            <dd>
              <Address value={vault} label="Vault" copyLabel="Copy the vault's address" />
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Token</dt>
            <dd>
              <Address value={token} label="Token" copyLabel="Copy the token's address" />
            </dd>
          </div>
        </dl>
      </Disclosure>
      <Status presentation={{ tone: "Caution", icon: "Alert", label: "Use this form. Money sent straight to the vault's address does not count." }} />
    </>
  );
}
