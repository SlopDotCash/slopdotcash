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

describe("shellWrites crypto, signing and key generation", () => {
  it("counts the files gpg writes, explicit and derived", () => {
    expect(shellWrites("gpg --encrypt -r bob -o gen/msg.gpg msg.txt", "/repo")).toEqual(["/repo/gen/msg.gpg"]);
    expect(shellWrites("gpg -e -r bob --output=gen/msg.gpg msg.txt", "/repo")).toEqual(["/repo/gen/msg.gpg"]);
    expect(shellWrites("gpg -ogen/msg.gpg -e -r bob msg.txt", "/repo")).toEqual(["/repo/gen/msg.gpg"]);
    expect(shellWrites("gpg -c gen/secret.txt", "/repo")).toEqual(["/repo/gen/secret.txt.gpg"]);
    expect(shellWrites("gpg --symmetric --armor gen/secret.txt", "/repo")).toEqual(["/repo/gen/secret.txt.asc"]);
    expect(shellWrites("gpg --detach-sign gen/release.tar", "/repo")).toEqual(["/repo/gen/release.tar.sig"]);
    expect(shellWrites("gpg -b -a gen/release.tar", "/repo")).toEqual(["/repo/gen/release.tar.asc"]);
    expect(shellWrites("gpg --clearsign gen/notes.txt", "/repo")).toEqual(["/repo/gen/notes.txt.asc"]);
    expect(shellWrites("gpg --export -o gen/pub.asc bob", "/repo")).toEqual(["/repo/gen/pub.asc"]);
    expect(shellWrites("gpg --decrypt -o gen/plain.txt msg.gpg", "/repo")).toEqual(["/repo/gen/plain.txt"]);
  });

  it("counts openssl's single-dash output options, past its inputs", () => {
    expect(shellWrites("openssl genpkey -algorithm RSA -out gen/key.pem", "/repo")).toEqual(["/repo/gen/key.pem"]);
    expect(shellWrites("openssl genrsa -out=gen/key.pem 2048", "/repo")).toEqual(["/repo/gen/key.pem"]);
    expect(shellWrites("openssl req -new -key key.pem -out gen/csr.pem -subj /CN=x", "/repo")).toEqual(["/repo/gen/csr.pem"]);
    expect(shellWrites("openssl req -newkey rsa:2048 -keyout gen/key.pem -out gen/cert.pem -x509", "/repo")).toEqual(["/repo/gen/key.pem", "/repo/gen/cert.pem"]);
    expect(shellWrites("openssl enc -aes-256-cbc -in plain.txt -out gen/enc.bin -pass pass:x", "/repo")).toEqual(["/repo/gen/enc.bin"]);
    expect(shellWrites("openssl x509 -req -in csr.pem -signkey key.pem -out gen/cert.pem", "/repo")).toEqual(["/repo/gen/cert.pem"]);
    expect(shellWrites("openssl pkcs12 -export -inkey key.pem -in cert.pem -out gen/bundle.p12", "/repo")).toEqual(["/repo/gen/bundle.p12"]);
    expect(shellWrites("openssl dgst -sha256 -sign key.pem -out gen/sig.bin release.tar", "/repo")).toEqual(["/repo/gen/sig.bin"]);
    expect(shellWrites("openssl rand -out gen/rand.bin 32", "/repo")).toEqual(["/repo/gen/rand.bin"]);
    expect(shellWrites("openssl ca -in csr.pem -out gen/cert.pem -outdir gen/ca", "/repo")).toEqual(["/repo/gen/cert.pem", "/repo/gen/ca"]);
  });

  it("counts ssh-keygen's key, certificate and signature writes", () => {
    expect(shellWrites("ssh-keygen -t ed25519 -f gen/id_ed25519 -N ''", "/repo")).toEqual(["/repo/gen/id_ed25519", "/repo/gen/id_ed25519.pub"]);
    expect(shellWrites("ssh-keygen -p -f gen/id_ed25519", "/repo")).toEqual(["/repo/gen/id_ed25519"]);
    expect(shellWrites("ssh-keygen -R example.com -f gen/known_hosts", "/repo")).toEqual(["/repo/gen/known_hosts"]);
    expect(shellWrites("ssh-keygen -s ca_key -I host -n example.com gen/id_ed25519.pub", "/repo")).toEqual(["/repo/gen/id_ed25519-cert.pub"]);
    expect(shellWrites("ssh-keygen -Y sign -f key -n file gen/release.tar", "/repo")).toEqual(["/repo/gen/release.tar.sig"]);
  });

  it("counts age, rage, age-keygen and sq output files", () => {
    expect(shellWrites("age -r age1qq -o gen/msg.age msg.txt", "/repo")).toEqual(["/repo/gen/msg.age"]);
    expect(shellWrites("age --encrypt --recipient age1qq --output gen/msg.age msg.txt", "/repo")).toEqual(["/repo/gen/msg.age"]);
    expect(shellWrites("rage -d -i key.txt -o gen/plain.txt msg.age", "/repo")).toEqual(["/repo/gen/plain.txt"]);
    expect(shellWrites("age-keygen -o gen/key.txt", "/repo")).toEqual(["/repo/gen/key.txt"]);
    expect(shellWrites("sq encrypt --recipient-cert cert.pgp --output gen/msg.pgp msg.txt", "/repo")).toEqual(["/repo/gen/msg.pgp"]);
    expect(shellWrites("cd sub && age -o ../gen/msg.age -r age1qq msg.txt", "/repo")).toEqual(["/repo/gen/msg.age"]);
  });

  it("counts minisign and signify key generation and signing by mode", () => {
    expect(shellWrites("minisign -G -p gen/minisign.pub -s gen/minisign.key", "/repo")).toEqual(["/repo/gen/minisign.pub", "/repo/gen/minisign.key"]);
    expect(shellWrites("minisign -S -s key.sec -m release.tar -x gen/release.tar.minisig", "/repo")).toEqual(["/repo/gen/release.tar.minisig"]);
    expect(shellWrites("minisign -S -s key.sec -m gen/release.tar", "/repo")).toEqual(["/repo/gen/release.tar.minisig"]);
    expect(shellWrites("signify -G -p gen/key.pub -s gen/key.sec", "/repo")).toEqual(["/repo/gen/key.pub", "/repo/gen/key.sec"]);
    expect(shellWrites("signify -S -s key.sec -m gen/release.tar", "/repo")).toEqual(["/repo/gen/release.tar.sig"]);
  });

  it("counts mkcert, cosign and cfssljson certificate writes", () => {
    expect(shellWrites("mkcert -cert-file gen/cert.pem -key-file gen/key.pem example.com", "/repo")).toEqual(["/repo/gen/cert.pem", "/repo/gen/key.pem"]);
    expect(shellWrites("mkcert -p12-file gen/bundle.p12 example.com", "/repo")).toEqual(["/repo/gen/bundle.p12"]);
    expect(shellWrites("cd gen && mkcert example.com", "/repo")).toEqual(["/repo/gen/example.com.pem", "/repo/gen/example.com-key.pem"]);
    expect(shellWrites("cd gen && mkcert '*.example.com'", "/repo")).toEqual(["/repo/gen/_wildcard.example.com.pem", "/repo/gen/_wildcard.example.com-key.pem"]);
    expect(shellWrites("cosign sign-blob --key cosign.key --output-signature gen/sig.txt release.tar", "/repo")).toEqual(["/repo/gen/sig.txt"]);
    expect(shellWrites("cosign generate-key-pair --output-key-prefix gen/cosign", "/repo")).toEqual(["/repo/gen/cosign.key", "/repo/gen/cosign.pub"]);
    expect(shellWrites("cosign generate-key-pair", "/repo")).toEqual(["/repo/cosign.key", "/repo/cosign.pub"]);
    expect(shellWrites("cfssl gencert -ca ca.pem csr.json | cfssljson -bare gen/cert", "/repo")).toEqual(["/repo/gen/cert.pem", "/repo/gen/cert-key.pem", "/repo/gen/cert.csr"]);
  });

  it("counts sops, htpasswd, keytool, certbot and step writes", () => {
    expect(shellWrites("sops --output gen/enc.yaml -e secrets.yaml", "/repo")).toEqual(["/repo/gen/enc.yaml"]);
    expect(shellWrites("sops -i gen/secrets.yaml", "/repo")).toEqual(["/repo/gen/secrets.yaml"]);
    expect(shellWrites("sops --in-place gen/secrets.yaml", "/repo")).toEqual(["/repo/gen/secrets.yaml"]);
    expect(shellWrites("htpasswd -bc gen/.htpasswd alice secret", "/repo")).toEqual(["/repo/gen/.htpasswd"]);
    expect(shellWrites("htpasswd -D gen/.htpasswd alice", "/repo")).toEqual(["/repo/gen/.htpasswd"]);
    expect(shellWrites("keytool -genkeypair -alias app -keystore gen/keystore.jks -storepass changeit", "/repo")).toEqual(["/repo/gen/keystore.jks"]);
    expect(shellWrites("keytool -exportcert -alias app -keystore ks.jks -file gen/cert.der", "/repo")).toEqual(["/repo/gen/cert.der"]);
    expect(shellWrites("keytool -certreq -alias app -keystore ks.jks -file gen/app.csr", "/repo")).toEqual(["/repo/gen/app.csr"]);
    expect(shellWrites("keytool -importkeystore -srckeystore old.jks -destkeystore gen/new.jks", "/repo")).toEqual(["/repo/gen/new.jks"]);
    expect(shellWrites("certbot certonly --standalone -d example.com --cert-path gen/cert.pem --key-path gen/key.pem --fullchain-path gen/fullchain.pem", "/repo")).toEqual(["/repo/gen/cert.pem", "/repo/gen/key.pem", "/repo/gen/fullchain.pem"]);
    expect(shellWrites("certbot renew --config-dir gen/letsencrypt", "/repo")).toEqual(["/repo/gen/letsencrypt"]);
    expect(shellWrites("step crypto keypair gen/key.pub gen/key.priv", "/repo")).toEqual(["/repo/gen/key.pub", "/repo/gen/key.priv"]);
    expect(shellWrites("step certificate create example.com gen/cert.crt gen/cert.key", "/repo")).toEqual(["/repo/gen/cert.crt", "/repo/gen/cert.key"]);
    expect(shellWrites("sudo gpg -o gen/msg.gpg -e -r bob msg.txt", "/repo")).toEqual(["/repo/gen/msg.gpg"]);
  });

  it("does not count stdout, verification, listing or input files", () => {
    expect(shellWrites("gpg --export bob", "/repo")).toEqual([]);
    expect(shellWrites("gpg --decrypt msg.gpg", "/repo")).toEqual([]);
    expect(shellWrites("gpg --verify release.tar.sig release.tar", "/repo")).toEqual([]);
    expect(shellWrites("gpg -o - -e -r bob msg.txt", "/repo")).toEqual([]);
    expect(shellWrites("openssl genrsa 2048", "/repo")).toEqual([]);
    expect(shellWrites("openssl x509 -in gen/cert.pem -noout -text", "/repo")).toEqual([]);
    expect(shellWrites("openssl verify -CAfile ca.pem gen/cert.pem", "/repo")).toEqual([]);
    expect(shellWrites("ssh-keygen -y -f gen/id_ed25519", "/repo")).toEqual([]);
    expect(shellWrites("ssh-keygen -l -f gen/id_ed25519.pub", "/repo")).toEqual([]);
    expect(shellWrites("ssh-keygen -Y verify -f allowed_signers -I bob -n file -s sig gen/release.tar", "/repo")).toEqual([]);
    expect(shellWrites("age -r age1qq msg.txt", "/repo")).toEqual([]);
    expect(shellWrites("age -o- -r age1qq msg.txt", "/repo")).toEqual([]);
    expect(shellWrites("age-keygen", "/repo")).toEqual([]);
    expect(shellWrites("minisign -V -p minisign.pub -m gen/release.tar -x release.tar.minisig", "/repo")).toEqual([]);
    expect(shellWrites("signify -V -p key.pub -m gen/release.tar -x release.tar.sig", "/repo")).toEqual([]);
    expect(shellWrites("mkcert -install", "/repo")).toEqual([]);
    expect(shellWrites("cosign verify-blob --key cosign.pub --signature gen/sig.txt release.tar", "/repo")).toEqual([]);
    expect(shellWrites("sops -d gen/secrets.yaml", "/repo")).toEqual([]);
    expect(shellWrites("htpasswd -nb alice secret", "/repo")).toEqual([]);
    expect(shellWrites("keytool -list -keystore gen/keystore.jks", "/repo")).toEqual([]);
    expect(shellWrites("certbot certificates", "/repo")).toEqual([]);
  });
});
