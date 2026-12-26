// spec/cards/payouts.md, "The setup page names the payee, and says what waits, what is on its way and what was paid"; spec/cards/payouts.md, "An admin picks who is paid, and only that person gives bank details"; spec/slopbot/cardPages.md, "A named payee opens setup without write access, and sees only their own step"
import { Button, Checkbox, Field, Input, Label, ListItem, RadioGroup, Select } from "@repo/ui";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { useAction } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { type CardPayoutsView, openBankDetails } from "./cards.vibe";
import { dollars } from "./money.ts";
import { cardTerms, maintainerTerms, payoutPlaces } from "./terms.ts";
import { lastPayoutWords, payeeWords, utc } from "./text.ts";

const linkClass = "text-primary underline underline-offset-4";
export function OnHold() {
  return <p className="font-medium">Your payout is on hold. Email {mail}.</p>;
}

const mail = (
  <a className={linkClass} href={`mailto:${cardTerms.help}`}>
    {cardTerms.help}
  </a>
);

export function TermsBox({ agreed, missing, onChange }: { agreed: boolean; missing: boolean; onChange: (agreed: boolean) => void }) {
  const id = useId();
  return (
    <>
      <div className="flex items-start gap-3">
        <Checkbox id={id} className="mt-0.5" checked={agreed} invalid={missing} aria-describedby={missing ? `${id}-missing` : undefined} onCheckedChange={(next) => onChange(next === true)} />
        <Label htmlFor={id} className="leading-prose">
          <span>
            I accept the{" "}
            <a className={linkClass} href={maintainerTerms.page}>
              maintainer terms
            </a>{" "}
            for this repository.
          </span>
        </Label>
      </div>
      {missing ? (
        <p id={`${id}-missing`} role="alert" className="text-sm text-destructive">
          Tick the box to continue.
        </p>
      ) : null}
    </>
  );
}

function BankDetails({ runtime, actor, repository, payouts }: { runtime: PageRuntime; actor: string; repository: string; payouts: CardPayoutsView }) {
  const [country, setCountry] = useState("US");
  const [entity, setEntity] = useState<"person" | "company">("person");
  const [email, setEmail] = useState("");
  const { busy, error, act } = useAction(runtime, "Stripe did not answer. Try again in a few minutes.");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    act(openBankDetails(actor, repository, { country, entity, email: email.trim() }), (url) => location.assign(url));
  };
  const added = payouts.payee?.details !== "missing";
  return (
    <form aria-label="Your bank details" className="flex flex-col items-start gap-4 border-t border-border pt-4" onSubmit={submit}>
      <h3 className="font-semibold">{added ? "Change your bank details" : "Add your bank details"}</h3>
      <p className="text-sm">
        You are the one being paid. Stripe takes your bank details on its own page and may ask for more about you. We never see the account.
      </p>
      <Field label="Country you are paid in" className="w-full max-w-md">
        <Select value={country} onChange={(event) => setCountry(event.currentTarget.value)}>
          {payoutPlaces.map((place) => (
            <option key={place.code} value={place.code}>
              {place.name}
            </option>
          ))}
        </Select>
      </Field>
      <RadioGroup
        legend="Who is paid"
        value={entity}
        onValueChange={(next) => setEntity(next === "company" ? "company" : "person")}
        options={[{ value: "person", label: "A person" }, { value: "company", label: "A company" }]}
      />
      <Field label="Email for Stripe" hint="It goes to Stripe. We don't keep it." className="w-full max-w-md">
        <Input type="email" value={email} autoComplete="email" maxLength={254} required onChange={(event) => setEmail(event.currentTarget.value)} />
      </Field>
      {added ? <p className="text-sm">A change makes payouts wait {maintainerTerms.settleDays} days.</p> : null}
      <Button type="submit" loading={busy}>
        Continue to Stripe
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function PayoutFacts({ payouts }: { payouts: CardPayoutsView }) {
  const { last, onItsWayMinor, paidMinor, payee, waitsFor } = payouts;
  return (
    <>
      {onItsWayMinor + paidMinor > 0 || last !== null ? (
        <ul className="flex flex-wrap gap-x-6 gap-y-2 font-medium">
          <li>{dollars(onItsWayMinor)} on its way</li>
          <li>{dollars(paidMinor)} paid out</li>
        </ul>
      ) : null}
      {last === null ? null : <p>{lastPayoutWords(last)}</p>}
      {waitsFor === "hold" ? <OnHold /> : null}
      {waitsFor === "check" ? <p>We are still checking the next payout. There is nothing you need to do.</p> : null}
      {waitsFor === "admin" && payee !== null ? <p>Payouts wait. The person who named {payee.login} no longer has admin access here. Someone who has it can confirm {payee.login} on this page.</p> : null}
      {waitsFor === "disputes" ? <p>Payouts are paused after two disputed charges.</p> : null}
    </>
  );
}

export function PayeeStep({ runtime, actor, repository, payouts, actions, children }: { runtime: PageRuntime; actor: string; repository: string; payouts: CardPayoutsView; actions?: ReactNode; children?: ReactNode }) {
  const { detailsOpen, payee, started } = payouts;
  return (
    <div role="group" aria-label="Who is paid" className="flex flex-col gap-4 border-t border-border pt-4">
      <h3 className="font-semibold">Who is paid</h3>
      {payee === null ? (
        <p>Nobody is named yet. The project&apos;s part is kept until someone is.</p>
      ) : (
        <>
          <ul>
            <ListItem title={payee.login} detail={payeeWords[payee.details]} actions={actions} />
          </ul>
          {payee.settlesAt === null ? null : <p>The last change waits {maintainerTerms.settleDays} days. It is clear on {utc(payee.settlesAt)}.</p>}
          {payee.taxForm === "needed" ? (
            <p>
              We need a tax form before your first bank payout. Email {mail} and we&apos;ll send you the right one. Don&apos;t email the filled-in form or any tax number there.
            </p>
          ) : null}
        </>
      )}
      {children}
      {payee?.isYou === true && detailsOpen ? <BankDetails runtime={runtime} actor={actor} repository={repository} payouts={payouts} /> : null}
      {payee !== null && !payee.isYou && payee.details === "missing" ? <p className="text-sm">Ask {payee.login} to sign in and open this page. Only they can add their bank details.</p> : null}
      {started ? <p className="text-sm">We pay on the 1st of each month, once {maintainerTerms.leastPayout} or more is ready. A bank can take a few days.</p> : null}
    </div>
  );
}

export function PayeeForm({ named, busy, oldTerms, onName }: { named: boolean; busy: boolean; oldTerms: boolean; onName: (login: string, done: () => void) => void }) {
  const [login, setLogin] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [missing, setMissing] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setMissing(oldTerms && !agreed);
    if ((agreed || !oldTerms) && login.trim() !== "") onName(login.trim(), () => {
      setLogin("");
      setAgreed(false);
    });
  };
  return (
    <form className="flex flex-col items-start gap-3" onSubmit={submit}>
      <Field label={named ? "GitHub login of someone else to pay" : "GitHub login of who is paid"} hint="One person. They can be paid as a person or as a company. Only someone with admin access can set this." className="w-full max-w-md">
        <Input value={login} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={40} required onChange={(event) => setLogin(event.currentTarget.value)} />
      </Field>
      {oldTerms ? (
        <TermsBox
          agreed={agreed}
          missing={missing}
          onChange={(next) => {
            setAgreed(next);
            setMissing(false);
          }}
        />
      ) : null}
      <Button type="submit" size="sm" loading={busy}>
        {named ? "Change who is paid" : "Save who is paid"}
      </Button>
    </form>
  );
}
