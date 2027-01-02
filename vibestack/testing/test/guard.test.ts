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

describe("shellWrites hosting or platform CLIs", () => {
  it("counts the file a hosting or platform CLI writes", () => {
    expect(shellWrites("vercel env pull gen/.env.local", "/repo")).toEqual(["/repo/gen/.env.local"]);
    expect(shellWrites("heroku pg:backups:download --output gen/backup.dump", "/repo")).toEqual(["/repo/gen/backup.dump"]);
    expect(shellWrites("supabase db dump --file gen/dump.sql", "/repo")).toEqual(["/repo/gen/dump.sql"]);
    expect(shellWrites("firebase emulators:export gen/emulator-data", "/repo")).toEqual(["/repo/gen/emulator-data"]);
    expect(shellWrites("firebase auth:export gen/users.json", "/repo")).toEqual(["/repo/gen/users.json"]);
    expect(shellWrites("serverless package --package gen/package", "/repo")).toEqual(["/repo/gen/package"]);
    expect(shellWrites("serverless create --template aws-nodejs --path gen/service", "/repo")).toEqual(["/repo/gen/service"]);
    expect(shellWrites("wrangler d1 export app-db --output gen/dump.sql", "/repo")).toEqual(["/repo/gen/dump.sql"]);
    expect(shellWrites("wrangler r2 object get bucket/file.txt --file gen/file.txt", "/repo")).toEqual(["/repo/gen/file.txt"]);
    expect(shellWrites("wrangler types gen/worker-configuration.d.ts", "/repo")).toEqual(["/repo/gen/worker-configuration.d.ts"]);
    expect(shellWrites("wrangler init gen/worker", "/repo")).toEqual(["/repo/gen/worker"]);
    expect(shellWrites("create-vite gen/app --template react-ts", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("create-next-app gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("ng new gen/app --routing --style=css", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("vue create gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("nuxi init gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("rails new gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("django-admin startproject mysite gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("composer create-project laravel/laravel gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("dotnet new webapi --output gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("mix phx.new gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("degit --force user/template gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("shopify theme pull --path gen/theme", "/repo")).toEqual(["/repo/gen/theme"]);
    expect(shellWrites("sanity dataset export --overwrite production gen/data.tar.gz", "/repo")).toEqual(["/repo/gen/data.tar.gz"]);
    expect(shellWrites("contentful space export --export-dir gen/export", "/repo")).toEqual(["/repo/gen/export"]);
    expect(shellWrites("ghost install local --dir gen/ghost", "/repo")).toEqual(["/repo/gen/ghost"]);
    expect(shellWrites("wp core download --path=gen/wordpress", "/repo")).toEqual(["/repo/gen/wordpress"]);
    expect(shellWrites("wp db export --porcelain gen/dump.sql", "/repo")).toEqual(["/repo/gen/dump.sql"]);
    expect(shellWrites("drush sql:dump --result-file=gen/dump.sql", "/repo")).toEqual(["/repo/gen/dump.sql"]);
    expect(shellWrites("flutter create gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("ionic start gen/app blank", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("cordova create gen/app com.example.app AppName", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("sudo wp db export gen/dump.sql", "/repo")).toEqual(["/repo/gen/dump.sql"]);
    expect(shellWrites("cd gen && create-vite app", "/repo")).toEqual(["/repo/gen/app"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("vercel deploy", "/repo")).toEqual([]);
    expect(shellWrites("netlify deploy", "/repo")).toEqual([]);
    expect(shellWrites("flyctl deploy", "/repo")).toEqual([]);
    expect(shellWrites("heroku create example-app", "/repo")).toEqual([]);
    expect(shellWrites("firebase deploy", "/repo")).toEqual([]);
    expect(shellWrites("wrangler deploy", "/repo")).toEqual([]);
    expect(shellWrites("supabase migration new add_users", "/repo")).toEqual([]);
  });
});
