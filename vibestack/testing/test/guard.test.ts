import { describe, expect, it } from "vitest";
import { decide, shellWrites } from "../../guard.ts";

describe("shellWrites", () => {
  it("counts >&file as a write, like &>file and >file", () => {
    expect(shellWrites("echo x >&gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x >& gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x >>&gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x &>gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });

  it("does not count descriptor duplication or closing as a write", () => {
    expect(shellWrites("echo x 2>&1", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2", "/repo")).toEqual([]);
    expect(shellWrites("echo x >& 2", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >& 2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x 1>&2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2-foo", "/repo")).toEqual(["/repo/2-foo"]);
  });

  it("resolves writes after cd options in the directory cd names", () => {
    expect(shellWrites("cd -P gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd -L gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd -- gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});

describe("decide remote commands", () => {
  it("asks before destructive remote subcommands in every entry form", () => {
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: "/repo" }).kind;
    for (const sub of ["destroy", "setup", "add ssh box", "enable", "disable", "gc --yes"]) {
      expect(kind(`vibestack-remote ${sub}`)).toBe("ask");
      expect(kind(`vibestack remote ${sub}`)).toBe("ask");
      expect(kind(`spec remote ${sub}`)).toBe("ask");
      expect(kind(`pnpm exec vibestack remote ${sub}`)).toBe("ask");
    }
    expect(kind("vibestack remote status")).toBe("allow");
    expect(kind("vibestack remote gc")).toBe("allow");
  });
});

describe("shell comments", () => {
  it("does not count commented-out redirects or deletes as writes", () => {
    expect(shellWrites("echo ok # > gen/f", "/repo")).toEqual([]);
    expect(shellWrites("echo a#b > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo '# > gen/f'", "/repo")).toEqual([]);
    expect(shellWrites("echo ok # note\necho x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});

describe("shellWrites finance and accounting tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file a finance or accounting tool writes, as shellWrites is specified to count every file a shell command line writes", () => {
    const cases: [string, string[]][] = [
    ["ledger -f gen/books.ledger balance", []],
    ["ledger -f gen/books.ledger -o gen/balance.txt balance", ["/repo/gen/balance.txt"]],
    ["ledger --file gen/books.ledger print", []],
    ["ledger --output=gen/register.txt register expenses", ["/repo/gen/register.txt"]],
    ["ledger -f gen/books.ledger --cache gen/books.cache balance", ["/repo/gen/books.cache"]],
    ["ledger --help", []],
    ["hledger -f gen/books.journal balance", []],
    ["hledger -f gen/books.journal print -o gen/print.txt", ["/repo/gen/print.txt"]],
    ["hledger -f gen/books.journal add", ["/repo/gen/books.journal"]],
    ["hledger add", ["/repo"]],
    ["hledger -f gen/books.journal import gen/bank.csv", ["/repo/gen/books.journal"]],
    ["hledger -f gen/books.journal import --dry-run gen/bank.csv", []],
    ["hledger balance -o -", []],
    ["hledger-ui -f gen/books.journal", ["/repo/gen/books.journal"]],
    ["hledger-web --port 5000 -f gen/books.journal", ["/repo/gen/books.journal"]],
    ["hledger-iadd -f gen/books.journal", ["/repo/gen/books.journal"]],
    ["hledger-interest -f gen/books.journal liabilities:loan", []],
    ["hledger-interest -f gen/books.journal -o gen/interest.journal liabilities:loan", ["/repo/gen/interest.journal"]],
    ["hledger-stockquotes -f gen/books.journal", []],
    ["hledger-stockquotes --output gen/prices.journal", ["/repo/gen/prices.journal"]],
    ["hledger-diff -f gen/a.journal gen/b.journal", []],
    ["hledger-lots -f gen/books.journal", []],
    ["hledger-lots -f gen/books.journal -o gen/lots.txt", ["/repo/gen/lots.txt"]],
    ["bean-check gen/books.beancount", []],
    ["bean-query gen/books.beancount", []],
    ["bean-query -o gen/balances.csv gen/books.beancount", ["/repo/gen/balances.csv"]],
    ["bean-report gen/books.beancount balances", []],
    ["bean-extract gen/import.py gen/bank.csv", []],
    ["bean-extract -o gen/new.beancount gen/import.py gen/bank.csv", ["/repo/gen/new.beancount"]],
    ["bean-price gen/books.beancount", []],
    ["bean-price -o gen/prices.beancount gen/books.beancount", ["/repo/gen/prices.beancount"]],
    ["bean-format gen/books.beancount", []],
    ["bean-format -o gen/books.beancount gen/books.beancount", ["/repo/gen/books.beancount"]],
    ["bean-file gen/import.py gen/downloads -o gen/documents", ["/repo/gen/documents"]],
    ["bean-file gen/import.py gen/downloads", ["/repo"]],
    ["bean-identify gen/import.py gen/downloads", []],
    ["bean-doctor gen/books.beancount", []],
    ["bean-bake -o gen/baked gen/books.beancount", ["/repo/gen/baked"]],
    ["bean-example", []],
    ["bean-import identify gen/downloads", []],
    ["bean-import extract -e gen/books.beancount gen/downloads", []],
    ["bean-import extract -o gen/new.beancount gen/downloads", ["/repo/gen/new.beancount"]],
    ["bean-import archive -o gen/documents gen/downloads", ["/repo/gen/documents"]],
    ["bean-web gen/books.beancount", ["/repo"]],
    ["fava gen/books.beancount", ["/repo"]],
    ["fava --port 5000 gen/books.beancount", ["/repo"]],
    ["fava --help", []],
    ["paisa serve", ["/repo"]],
    ["paisa init", ["/repo"]],
    ["paisa --data-dir gen/paisa serve", ["/repo/gen/paisa"]],
    ["reckon -f gen/bank.csv -a assets:bank", []],
    ["reckon -f gen/bank.csv --output-file gen/bank.ledger", ["/repo/gen/bank.ledger"]],
    ["ledger-autosync -a assets:bank gen/bank.ofx gen/books.ledger", ["/repo"]],
    ["ledger-autosync --dry-run gen/bank.ofx gen/books.ledger", []],
    ["ledger2beancount gen/books.ledger", []],
    ["ledger2beancount -o gen/books.beancount gen/books.ledger", ["/repo/gen/books.beancount"]],
    ["beancount2ledger gen/books.beancount", []],
    ["beancount2ledger --output gen/books.ledger gen/books.beancount", ["/repo/gen/books.ledger"]],
    ["pricehist fetch AAPL", []],
    ["pricehist -o gen/prices.csv fetch AAPL", ["/repo/gen/prices.csv"]],
    ["ofxclient download assets:bank", ["/repo"]],
    ["ofx2csv gen/bank.ofx", []],
    ["ofx2csv -o gen/bank.csv gen/bank.ofx", ["/repo/gen/bank.csv"]],
    ["csv2ofx gen/bank.csv", []],
    ["csv2ofx gen/bank.csv gen/bank.ofx", ["/repo/gen/bank.ofx"]],
    ["bank2ynab --conf gen/bank2ynab.conf", ["/repo"]],
    ["bank2ynab --download-dir gen/downloads", ["/repo/gen/downloads"]],
    ["gnucash gen/books.gnucash", ["/repo/gen/books.gnucash"]],
    ["gnucash --help", []],
    ["kmymoney gen/books.kmy", ["/repo/gen/books.kmy"]],
    ["kmymoney --help", []],
    ["homebank gen/books.xhb", ["/repo/gen/books.xhb"]],
    ["homebank --help", []],
    ["grisbi gen/books.gsb", ["/repo/gen/books.gsb"]],
    ["grisbi --help", []],
    ["skrooge gen/books.skrooge", ["/repo/gen/books.skrooge"]],
    ["skrooge --help", []],
    ["eqonomize gen/books.eqz", ["/repo/gen/books.eqz"]],
    ["eqonomize --help", []],
    ["moneydance gen/books.moneydance", ["/repo/gen/books.moneydance"]],
    ["moneydance --help", []],
    ["buddi gen/books.buddi", ["/repo/gen/books.buddi"]],
    ["buddi --help", []],
    ["jgnash gen/books.jgnash", ["/repo/gen/books.jgnash"]],
    ["jgnash --help", []],
    ["mmex gen/books.mmb", ["/repo/gen/books.mmb"]],
    ["mmex --help", []],
    ["money-manager-ex gen/books.mmb", ["/repo/gen/books.mmb"]],
    ["money-manager-ex --help", []],
    ["banktivity gen/books.banktivity", ["/repo/gen/books.banktivity"]],
    ["banktivity --help", []],
    ["moneywell gen/books.moneywell", ["/repo/gen/books.moneywell"]],
    ["moneywell --help", []],
    ["quicken gen/books.qdf", ["/repo/gen/books.qdf"]],
    ["quicken --help", []],
    ["quickbooks gen/company.qbw", ["/repo/gen/company.qbw"]],
    ["quickbooks --help", []],
    ["sage50 gen/company.sage", ["/repo/gen/company.sage"]],
    ["sage50 --help", []],
    ["myob gen/company.myox", ["/repo/gen/company.myox"]],
    ["myob --help", []],
    ["tallyprime gen/company.tally", ["/repo/gen/company.tally"]],
    ["tallyprime --help", []],
    ["turbotax gen/tax.tax2025", ["/repo/gen/tax.tax2025"]],
    ["turbotax --help", []],
    ["taxact gen/tax.taxact", ["/repo/gen/tax.taxact"]],
    ["taxact --help", []],
    ["drake gen/tax.drake", ["/repo/gen/tax.drake"]],
    ["drake --help", []],
    ["lacerte gen/tax.lacerte", ["/repo/gen/tax.lacerte"]],
    ["lacerte --help", []],
    ["ultratax gen/tax.ultratax", ["/repo/gen/tax.ultratax"]],
    ["ultratax --help", []],
    ["proseries gen/tax.proseries", ["/repo/gen/tax.proseries"]],
    ["proseries --help", []],
    ["atx gen/tax.atx", ["/repo/gen/tax.atx"]],
    ["atx --help", []],
    ["portfolio-performance gen/portfolio.xml", ["/repo/gen/portfolio.xml"]],
    ["portfolio-performance --help", []],
    ["PortfolioPerformance gen/portfolio.xml", ["/repo/gen/portfolio.xml"]],
    ["PortfolioPerformance --help", []],
    ["terminal64 gen/expert.mq5", ["/repo/gen/expert.mq5"]],
    ["terminal64 --help", []],
    ["metatrader gen/expert.mq4", ["/repo/gen/expert.mq4"]],
    ["metatrader --help", []],
    ["gnucash", ["/repo"]],
    ["gnucash --logto gen/gnucash.log gen/books.gnucash", ["/repo/gen/gnucash.log", "/repo/gen/books.gnucash"]],
    ["gnucash-cli --quotes info", []],
    ["gnucash-cli --quotes dump NASDAQ AAPL", []],
    ["gnucash-cli --quotes get gen/books.gnucash", ["/repo/gen/books.gnucash"]],
    ["gnucash-cli --report list", []],
    ["gnucash-cli --report run --name Balance --export-type html gen/books.gnucash", []],
    ["gnucash-cli --report run --name Balance --output-file gen/balance.html gen/books.gnucash", ["/repo/gen/balance.html"]],
    ["odoo -c gen/odoo.conf -d gen/company", ["/repo"]],
    ["odoo --data-dir gen/odoo-data -d company", ["/repo/gen/odoo-data"]],
    ["odoo --logfile gen/odoo.log --stop-after-init -i account", ["/repo/gen/odoo.log"]],
    ["odoo scaffold gen/module", ["/repo"]],
    ["odoo-bin -c gen/odoo.conf", ["/repo"]],
    ["odoo-bin --pidfile gen/odoo.pid", ["/repo/gen/odoo.pid"]],
    ["trytond -c gen/trytond.conf", ["/repo"]],
    ["trytond --logfile gen/trytond.log", ["/repo/gen/trytond.log"]],
    ["tryton -s localhost -d company", ["/repo"]],
    ["trytond-admin -c gen/trytond.conf -d company --all", ["/repo"]],
    ["idempiere", ["/repo"]],
    ["adempiere", ["/repo"]],
    ["invoice2data gen/invoice.pdf", []],
    ["invoice2data --output-format csv --output-file gen/invoice.csv gen/invoice.pdf", ["/repo/gen/invoice.csv"]],
    ["timetrap in client-project", ["/repo"]],
    ["timetrap out", ["/repo"]],
    ["timetrap display", []],
    ["timetrap now", []],
    ["watson start client-project", ["/repo"]],
    ["watson stop", ["/repo"]],
    ["watson log", []],
    ["watson report", []],
    ["bartib start -p client-project", ["/repo"]],
    ["bartib -f gen/bartib.log start -p client-project", ["/repo/gen/bartib.log"]],
    ["bartib report", []],
    ["utt add client-project", ["/repo"]],
    ["utt report", []],
    ["utt --data-dir gen/utt add client-project", ["/repo/gen/utt"]],
    ["freqtrade trade -c gen/config.json", ["/repo"]],
    ["freqtrade trade --db-url sqlite:///gen/trades.sqlite -c gen/config.json", ["/repo"]],
    ["freqtrade backtesting -c gen/config.json --export trades --export-filename gen/backtest.json", ["/repo/gen/backtest.json"]],
    ["freqtrade backtesting -c gen/config.json --export none", []],
    ["freqtrade download-data --exchange kraken --pairs BTC/USDT --datadir gen/data", ["/repo/gen/data"]],
    ["freqtrade create-userdir --userdir gen/user_data", ["/repo/gen/user_data"]],
    ["freqtrade hyperopt -c gen/config.json", ["/repo"]],
    ["freqtrade list-exchanges", []],
    ["freqtrade list-data -c gen/config.json", []],
    ["hummingbot --config gen/hummingbot.yml", ["/repo"]],
    ["octobot --data-dir gen/octobot", ["/repo/gen/octobot"]],
    ["octobot", ["/repo"]],
    ["jesse backtest 2025-01-01 2025-12-01", ["/repo"]],
    ["jesse import-candles Binance BTC-USDT", ["/repo"]],
    ["jesse routes", []],
    ["zipline ingest -b gen-bundle", ["/repo"]],
    ["zipline ingest --bundle-root gen/bundles -b gen-bundle", ["/repo/gen/bundles"]],
    ["zipline run -f gen/algo.py -o gen/results.pickle", ["/repo/gen/results.pickle"]],
    ["zipline run -f gen/algo.py", []],
    ["zipline bundles", []],
    ["gekko --config gen/gekko.js", ["/repo"]],
    ["zenbot trade --conf gen/zenbot.js", ["/repo"]],
    ["zenbot backfill --days 30", ["/repo"]],
    ["zenbot list-selectors", []],
    ["superalgos", ["/repo"]],
    ["cointop", ["/repo"]],
    ["cointop --cache-dir gen/cointop-cache", ["/repo/gen/cointop-cache"]],
    ["ticker AAPL MSFT", []],
    ["mop", []],
    ["coinmon -t 10", []],
    ["openbb", ["/repo"]],
    ["openbb --data-dir gen/openbb", ["/repo/gen/openbb"]],
    ["ib-gateway", ["/repo"]],
    ["ib-gateway --help", []],
    ["tws", ["/repo"]],
    ["tws --help", []],
    ["ninjatrader", ["/repo"]],
    ["ninjatrader --help", []],
    ["thinkorswim", ["/repo"]],
    ["thinkorswim --help", []],
    ["tradingview", ["/repo"]],
    ["tradingview --help", []],
    ["ctrader", ["/repo"]],
    ["ctrader --help", []],
    ["bookmap", ["/repo"]],
    ["bookmap --help", []],
    ["sierrachart", ["/repo"]],
    ["sierrachart --help", []],
    ["multicharts", ["/repo"]],
    ["multicharts --help", []],
    ["quantower", ["/repo"]],
    ["quantower --help", []],
    ["wealthfolio", ["/repo"]],
    ["wealthfolio --data-dir gen/wealthfolio", ["/repo/gen/wealthfolio"]],
    ["ghostfolio", ["/repo"]],
    ["ghostfolio --data-dir gen/ghostfolio", ["/repo/gen/ghostfolio"]],
    ["rotki", ["/repo"]],
    ["rotki --data-dir gen/rotki --logfile gen/rotki.log", ["/repo/gen/rotki", "/repo/gen/rotki.log"]],
    ["actual-server", ["/repo"]],
    ["actual-server --data-dir gen/actual", ["/repo/gen/actual"]],
    ["sudo hledger -f gen/books.journal add", ["/repo/gen/books.journal"]],
    ["timeout 30 freqtrade trade -c gen/config.json", ["/repo"]],
    ["pnpm exec fava gen/books.beancount", ["/repo"]],
    ["uvx bean-format -o gen/books.beancount gen/books.beancount", ["/repo/gen/books.beancount"]],
    ["busybox ledger -o gen/balance.txt balance", ["/repo/gen/balance.txt"]],
    ["go run ./cmd/hledger -f gen/books.journal add", ["/repo/gen/books.journal"]],
    ["python -m fava gen/books.beancount", ["/repo"]],
    ["python3 -u -m fava --port 5000 gen/books.beancount", ["/repo"]],
    ["python -m fava --help", []],
    ["python -m beancount.scripts.format -o gen/books.beancount gen/books.beancount", ["/repo/gen/books.beancount"]],
    ["python -m beancount.scripts.check gen/books.beancount", []],
    ["python -m beancount.scripts.file gen/import.py gen/downloads -o gen/documents", ["/repo/gen/documents"]],
    ["python -m beanquery -o gen/balances.csv gen/books.beancount", ["/repo/gen/balances.csv"]],
    ["python -m bean_format -o gen/books.beancount gen/books.beancount", ["/repo/gen/books.beancount"]],
    ["python -m freqtrade backtesting -c gen/config.json --export trades --export-filename gen/backtest.json", ["/repo/gen/backtest.json"]],
    ["python -m freqtrade list-exchanges", []],
    ["python -m pip install fava", []],
    ["python gen/import.py -m fava gen/books.beancount", []],
    ["ledger -o gen/balance.txt balance > gen/redirect.txt", ["/repo/gen/redirect.txt", "/repo/gen/balance.txt"]],
    ["hledger -f gen/books.journal balance --help=gen/not-a-file", []],
    ["unknown-finance-tool gen/books.ledger", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
