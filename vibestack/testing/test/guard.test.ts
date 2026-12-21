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

// Option spellings follow the tools' own documentation: nmap's -oN/-oX/-oG/-oS
// naming a file and -oA a basename growing .nmap, .xml and .gnmap, with '-'
// sending a format to stdout (https://nmap.org/book/output-formats-commandline-flags.html),
// ffuf's -o writing output to a file while -of names only its format and -od
// the directory for matched results (https://manpages.debian.org/testing/ffuf/ffuf.1.en.html),
// gobuster's -o naming the output file (https://manpages.ubuntu.com/manpages/jammy/man1/gobuster.1.html),
// hashcat's -o/--outfile defining the outfile for recovered hashes while
// --outfile-format and --session name no file (https://manpages.debian.org/testing/hashcat/hashcat.1.en.html),
// and nikto's -output writing output to the named file and -Save saving
// positive responses to a directory (https://man.archlinux.org/man/nikto.1.en).
describe("shellWrites security-assessment tools", () => {
  it("counts the file a security-assessment tool writes", () => {
    const cases: [string, string[]][] = [
    ["nmap -sV -oN gen/scan.txt example.com", ["/repo/gen/scan.txt"]],
    ["nmap -oX gen/scan.xml -oG gen/scan.gnmap example.com", ["/repo/gen/scan.xml", "/repo/gen/scan.gnmap"]],
    ["nmap -oS gen/scan.txt example.com", ["/repo/gen/scan.txt"]],
    ["nmap -oA gen/scan example.com", ["/repo/gen/scan.nmap", "/repo/gen/scan.xml", "/repo/gen/scan.gnmap"]],
    ["nmap -oXgen/scan.xml example.com", ["/repo/Xgen/scan.xml"]],
    ["nmap -iL gen/targets.txt -p 80,443 example.com", []],
    ["nmap -oN - example.com", []],
    ["nmap --resume gen/scan.txt", []],
    ["nmap --stylesheet gen/style.xsl -oX gen/scan.xml example.com", ["/repo/gen/scan.xml"]],
    ["nmap -sV example.com", []],
    ["ncrack -oN gen/crack.txt ssh://example.com", ["/repo/gen/crack.txt"]],
    ["ncrack -oA gen/crack example.com", ["/repo/gen/crack.nmap", "/repo/gen/crack.xml"]],
    ["masscan -p80,443 --output-format json --output-filename gen/mass.json 10.0.0.0/8", ["/repo/gen/mass.json"]],
    ["masscan -p80 -oJ gen/mass.json 10.0.0.0/8", ["/repo/gen/mass.json"]],
    ["masscan -p80 10.0.0.0/8", []],
    ["zmap -p 80 -o gen/zmap.csv", ["/repo/gen/zmap.csv"]],
    ["zmap -p 443 --output-file=gen/zmap.csv --log-file gen/zmap.log --metadata-file gen/meta.json", ["/repo/gen/zmap.csv", "/repo/gen/zmap.log", "/repo/gen/meta.json"]],
    ["zgrab2 http -o gen/grab.json", ["/repo/gen/grab.json"]],
    ["zgrab2 tls --output-file gen/grab.json --log-file gen/grab.log --metadata-file gen/meta.json", ["/repo/gen/grab.json", "/repo/gen/grab.log", "/repo/gen/meta.json"]],
    ["naabu -host example.com -o gen/ports.txt", ["/repo/gen/ports.txt"]],
    ["naabu -list gen/hosts.txt -output gen/ports.txt", ["/repo/gen/ports.txt"]],
    ["unicornscan -l gen/uni.log example.com", ["/repo/gen/uni.log"]],
    ["onesixtyone -c gen/community.txt -o gen/snmp.txt 10.0.0.0/24", ["/repo/gen/snmp.txt"]],
    ["smtp-user-enum -M VRFY -U gen/users.txt -o gen/smtp.txt -t example.com", ["/repo/gen/smtp.txt"]],
    ["enum4linux -o gen/enum.txt example.com", ["/repo/gen/enum.txt"]],
    ["enum4linux-ng -oJ gen/enum.json example.com", ["/repo/gen/enum.json"]],
    ["enum4linux-ng -oY gen/enum.yaml example.com", ["/repo/gen/enum.yaml"]],
    ["enum4linux-ng -oA gen/enum example.com", ["/repo/gen/enum.json", "/repo/gen/enum.yaml", "/repo/gen/enum.txt"]],
    ["amass enum -d example.com -o gen/amass.txt", ["/repo/gen/amass.txt"]],
    ["amass enum -d example.com -json gen/amass.json -dir gen/amass-db", ["/repo/gen/amass.json", "/repo/gen/amass-db"]],
    ["subfinder -d example.com -o gen/subs.txt", ["/repo/gen/subs.txt"]],
    ["subfinder -dL gen/domains.txt -oJ -o gen/subs.json", ["/repo/gen/subs.json"]],
    ["sublist3r -d example.com -o gen/subs.txt", ["/repo/gen/subs.txt"]],
    ["dnsrecon -d example.com --xml gen/dns.xml --csv gen/dns.csv --json gen/dns.json --db gen/dns.db", ["/repo/gen/dns.xml", "/repo/gen/dns.csv", "/repo/gen/dns.json", "/repo/gen/dns.db"]],
    ["dnsenum --dnsserver 8.8.8.8 -o gen/dnsenum.txt example.com", ["/repo/gen/dnsenum.txt"]],
    ["fierce --domain example.com --output gen/fierce.txt", ["/repo/gen/fierce.txt"]],
    ["theHarvester -d example.com -b bing -f gen/harvest", ["/repo/gen/harvest.xml", "/repo/gen/harvest.json"]],
    ["gau --o gen/urls.txt example.com", ["/repo/gen/urls.txt"]],
    ["katana -u https://example.com -o gen/katana.txt", ["/repo/gen/katana.txt"]],
    ["gospider -s https://example.com -o gen/gospider", ["/repo/gen/gospider"]],
    ["paramspider -d example.com -o gen/params.txt", ["/repo/gen/params.txt"]],
    ["arjun -u https://example.com -o gen/arjun.json -oT gen/arjun.txt", ["/repo/gen/arjun.json", "/repo/gen/arjun.txt"]],
    ["x8 -u https://example.com -w gen/words.txt -o gen/x8.txt", ["/repo/gen/x8.txt"]],
    ["waymore -i example.com -oU gen/urls.txt -oR gen/responses", ["/repo/gen/urls.txt", "/repo/gen/responses"]],
    ["httpx -l gen/hosts.txt -o gen/httpx.txt", ["/repo/gen/httpx.txt"]],
    ["dnsx -l gen/hosts.txt -o gen/dnsx.txt", ["/repo/gen/dnsx.txt"]],
    ["tlsx -host example.com -o gen/tlsx.txt", ["/repo/gen/tlsx.txt"]],
    ["cdncheck -i gen/ips.txt -o gen/cdn.txt", ["/repo/gen/cdn.txt"]],
    ["asnmap -d example.com -o gen/asn.txt", ["/repo/gen/asn.txt"]],
    ["mapcidr -cidr 10.0.0.0/24 -o gen/cidr.txt", ["/repo/gen/cidr.txt"]],
    ["uncover -q example.com -o gen/uncover.txt", ["/repo/gen/uncover.txt"]],
    ["chaos -d example.com -o gen/chaos.txt", ["/repo/gen/chaos.txt"]],
    ["shuffledns -d example.com -list gen/subs.txt -r gen/resolvers.txt -o gen/shuffle.txt", ["/repo/gen/shuffle.txt"]],
    ["alterx -l gen/subs.txt -o gen/alterx.txt", ["/repo/gen/alterx.txt"]],
    ["cloudlist -provider aws -o gen/cloud.txt", ["/repo/gen/cloud.txt"]],
    ["tldfinder -d example -o gen/tld.txt", ["/repo/gen/tld.txt"]],
    ["urlfinder -d example.com -o gen/urls.txt", ["/repo/gen/urls.txt"]],
    ["puredns resolve gen/domains.txt -r gen/resolvers.txt -w gen/resolved.txt", ["/repo/gen/resolved.txt"]],
    ["puredns bruteforce gen/words.txt example.com -r gen/resolvers.txt --write gen/found.txt --write-wildcards gen/wild.txt --write-massdns gen/mass.txt", ["/repo/gen/found.txt", "/repo/gen/wild.txt", "/repo/gen/mass.txt"]],
    ["massdns -r gen/resolvers.txt -t A -o S -w gen/massdns.txt gen/domains.txt", ["/repo/gen/massdns.txt"]],
    ["massdns -r gen/resolvers.txt -o S gen/domains.txt", []],
    ["zdns A --name-servers 8.8.8.8 --output-file gen/zdns.json", ["/repo/gen/zdns.json"]],
    ["interactsh-client -server example.com -o gen/interact.txt", ["/repo/gen/interact.txt"]],
    ["ffuf -u https://example.com/FUZZ -w gen/words.txt -o gen/ffuf.json -of json", ["/repo/gen/ffuf.json"]],
    ["ffuf -u https://example.com/FUZZ -w gen/words.txt -of json", []],
    ["ffuf -u https://example.com/FUZZ -w gen/words.txt -od gen/ffuf-out -debug-log gen/ffuf.log -audit-log gen/audit.log", ["/repo/gen/ffuf-out", "/repo/gen/ffuf.log", "/repo/gen/audit.log"]],
    ["gobuster dir -u https://example.com -w gen/words.txt -o gen/gobuster.txt", ["/repo/gen/gobuster.txt"]],
    ["gobuster dns -d example.com -w gen/words.txt --output gen/gobuster.txt", ["/repo/gen/gobuster.txt"]],
    ["feroxbuster -u https://example.com -w gen/words.txt -o gen/ferox.txt", ["/repo/gen/ferox.txt"]],
    ["dirsearch -u https://example.com -w gen/words.txt --format json -o gen/dirsearch.json", ["/repo/gen/dirsearch.json"]],
    ["dirb https://example.com gen/words.txt -o gen/dirb.txt", ["/repo/gen/dirb.txt"]],
    ["wfuzz -w gen/words.txt -f gen/wfuzz.json,json https://example.com/FUZZ", ["/repo/gen/wfuzz.json"]],
    ["wfuzz -w gen/words.txt -o raw https://example.com/FUZZ", []],
    ["dalfox url https://example.com --output gen/dalfox.txt", ["/repo/gen/dalfox.txt"]],
    ["nuclei -u https://example.com -o gen/nuclei.txt", ["/repo/gen/nuclei.txt"]],
    ["nuclei -l gen/hosts.txt -t gen/templates -je gen/nuclei.json -se gen/nuclei.sarif -me gen/nuclei-md -store-resp-dir gen/responses", ["/repo/gen/nuclei.json", "/repo/gen/nuclei.sarif", "/repo/gen/nuclei-md", "/repo/gen/responses"]],
    ["nuclei -u https://example.com -o --help", ["/repo/--help"]],
    ["nuclei --constructor -o gen/nuclei.txt", ["/repo/gen/nuclei.txt"]],
    ["constructor -o gen/nuclei.txt", []],
    ["nuclei --help", []],
    ["nuclei -version", []],
    ["nikto -host example.com -output gen/nikto.txt", ["/repo/gen/nikto.txt"]],
    ["nikto -host example.com -Format json -o gen/nikto.json -Save gen/nikto-responses", ["/repo/gen/nikto.json", "/repo/gen/nikto-responses"]],
    ["wpscan --url https://example.com --format json -o gen/wpscan.json", ["/repo/gen/wpscan.json"]],
    ["whatweb --log-json gen/whatweb.json --log-xml gen/whatweb.xml --log-verbose gen/whatweb.txt example.com", ["/repo/gen/whatweb.json", "/repo/gen/whatweb.xml", "/repo/gen/whatweb.txt"]],
    ["wafw00f https://example.com -f json -o gen/waf.json", ["/repo/gen/waf.json"]],
    ["testssl.sh --logfile gen/testssl.log --jsonfile gen/testssl.json --csvfile gen/testssl.csv --htmlfile gen/testssl.html example.com", ["/repo/gen/testssl.log", "/repo/gen/testssl.json", "/repo/gen/testssl.csv", "/repo/gen/testssl.html"]],
    ["testssl --outfile gen/testssl.txt example.com", ["/repo/gen/testssl.txt"]],
    ["testssl.sh --json=gen/testssl.json example.com", ["/repo/gen/testssl.json"]],
    ["testssl.sh --json example.com", []],
    ["sslyze --json_out gen/sslyze.json example.com", ["/repo/gen/sslyze.json"]],
    ["sslscan --xml=gen/sslscan.xml example.com", ["/repo/gen/sslscan.xml"]],
    ["sslscan --json=gen/sslscan.json example.com", ["/repo/gen/sslscan.json"]],
    ["zap.sh -cmd -quickurl https://example.com -quickout gen/zap.html", ["/repo/gen/zap.html"]],
    ["zap.sh -o 8090 -host 127.0.0.1", []],
    ["sqlmap -u https://example.com/?id=1 --output-dir gen/sqlmap", ["/repo/gen/sqlmap"]],
    ["sqlmap -u https://example.com/?id=1 -o --batch", []],
    ["sqlmap -u https://example.com/?id=1 --traffic-file gen/traffic.txt -t gen/traffic2.txt", ["/repo/gen/traffic.txt", "/repo/gen/traffic2.txt"]],
    ["commix -u https://example.com/?id=1 --output-dir gen/commix", ["/repo/gen/commix"]],
    ["hydra -l admin -P gen/passwords.txt -o gen/hydra.txt -b json example.com ssh", ["/repo/gen/hydra.txt"]],
    ["medusa -h example.com -u admin -P gen/passwords.txt -M ssh -O gen/medusa.log", ["/repo/gen/medusa.log"]],
    ["crowbar -b ssh -s example.com -u admin -C gen/passwords.txt -o gen/crowbar.txt", ["/repo/gen/crowbar.txt"]],
    ["hashcat -m 0 gen/hashes.txt gen/words.txt -o gen/cracked.txt", ["/repo/gen/cracked.txt"]],
    ["hashcat -m 0 --outfile=gen/cracked.txt --outfile-format 2 gen/hashes.txt gen/words.txt", ["/repo/gen/cracked.txt"]],
    ["hashcat -m 0 --session gen/session gen/hashes.txt gen/words.txt", []],
    ["hashcat -m 0 --debug-file gen/debug.txt --potfile-path gen/hashcat.pot --restore-file-path gen/hashcat.restore gen/hashes.txt gen/words.txt", ["/repo/gen/debug.txt", "/repo/gen/hashcat.pot", "/repo/gen/hashcat.restore"]],
    ["hashcat -m 0 --show gen/hashes.txt", []],
    ["hashcat --stdout gen/words.txt", []],
    ["john --session=gen/session gen/hashes.txt", ["/repo/gen/session.rec", "/repo/gen/session.log", "/repo/gen/session.pot"]],
    ["john --pot=gen/john.pot --wordlist=gen/words.txt gen/hashes.txt", ["/repo/gen/john.pot"]],
    ["john --show gen/hashes.txt", []],
    ["john --restore=gen/session", []],
    ["crunch 4 4 -o gen/words.txt", ["/repo/gen/words.txt"]],
    ["cewl -d 2 -w gen/words.txt https://example.com", ["/repo/gen/words.txt"]],
    ["rsmangler -f gen/words.txt -o gen/mangled.txt", ["/repo/gen/mangled.txt"]],
    ["aircrack-ng -w gen/words.txt -l gen/key.txt gen/capture.cap", ["/repo/gen/key.txt"]],
    ["airodump-ng -w gen/dump --bssid 00:11:22:33:44:55 wlan0", ["/repo/gen/dump-01.cap", "/repo/gen/dump-01.csv", "/repo/gen/dump-01.kismet.csv", "/repo/gen/dump-01.kismet.netxml", "/repo/gen/dump-01.log.csv"]],
    ["airodump-ng -w gen/dump --output-format csv,pcap wlan0", ["/repo/gen/dump-01.csv", "/repo/gen/dump-01.cap"]],
    ["hcxdumptool -i wlan0 -w gen/dump.pcapng", ["/repo/gen/dump.pcapng"]],
    ["hcxpcapngtool -o gen/hashes.txt -E gen/essids.txt gen/dump.pcapng", ["/repo/gen/hashes.txt", "/repo/gen/essids.txt"]],
    ["msfconsole -r gen/resource.rc -o gen/msf.log", ["/repo/gen/msf.log"]],
    ["msfvenom -p linux/x64/shell_reverse_tcp -f elf -o gen/payload.elf", ["/repo/gen/payload.elf"]],
    ["searchsploit apache", []],
    ["searchsploit -p 12345", []],
    ["searchsploit -m exploits/linux/remote/12345.py", ["/repo/12345.py"]],
    ["secretsdump.py -outputfile gen/dump example.com/admin", ["/repo/gen/dump.ntds", "/repo/gen/dump.sam", "/repo/gen/dump.secrets"]],
    ["impacket-secretsdump -outputfile gen/dump example.com/admin", ["/repo/gen/dump.ntds", "/repo/gen/dump.sam", "/repo/gen/dump.secrets"]],
    ["GetUserSPNs.py -outputfile gen/spns.txt example.com/admin", ["/repo/gen/spns.txt"]],
    ["impacket-GetUserSPNs -outputfile gen/spns.txt example.com/admin", ["/repo/gen/spns.txt"]],
    ["GetNPUsers.py -outputfile gen/npusers.txt example.com/", ["/repo/gen/npusers.txt"]],
    ["impacket-GetNPUsers -outputfile gen/npusers.txt example.com/", ["/repo/gen/npusers.txt"]],
    ["ntlmrelayx.py -tf gen/targets.txt -l gen/loot -of gen/hashes.txt --logfile gen/relay.log", ["/repo/gen/loot", "/repo/gen/hashes.txt", "/repo/gen/relay.log"]],
    ["impacket-ntlmrelayx -t smb://example.com -l gen/loot", ["/repo/gen/loot"]],
    ["certipy find -u admin@example.com -output gen/certipy", ["/repo/gen/certipy.txt", "/repo/gen/certipy.json"]],
    ["certipy req -u admin@example.com -ca example-CA -template User -out gen/cert.pfx", ["/repo/gen/cert.pfx"]],
    ["kerbrute userenum -d example.com --dc dc.example.com -o gen/kerbrute.txt gen/users.txt", ["/repo/gen/kerbrute.txt"]],
    ["ldapdomaindump -u example.com/admin -o gen/ldap dc.example.com", ["/repo/gen/ldap"]],
    ["adidnsdump -u example.com/admin -o gen/dns.csv dc.example.com", ["/repo/gen/dns.csv"]],
    ["netexec smb example.com -u admin -p secret --log gen/netexec.log", ["/repo/gen/netexec.log"]],
    ["crackmapexec smb example.com -u admin -p secret --log gen/cme.log", ["/repo/gen/cme.log"]],
    ["evil-winrm -i example.com -u admin -p secret -l gen/winrm-logs", ["/repo/gen/winrm-logs"]],
    ["mitmdump -w gen/flows.mitm", ["/repo/gen/flows.mitm"]],
    ["mitmproxy --save-stream-file gen/flows.mitm", ["/repo/gen/flows.mitm"]],
    ["mitmweb -w gen/flows.mitm --web-port 8081", ["/repo/gen/flows.mitm"]],
    ["ettercap -T -l gen/ettercap.log -w gen/ettercap.pcap", ["/repo/gen/ettercap.log", "/repo/gen/ettercap.pcap"]],
    ["ettercap -T -L gen/ettercap", ["/repo/gen/ettercap.eci", "/repo/gen/ettercap.ecp"]],
    ["dnschef --logfile gen/dnschef.log --fakeip 127.0.0.1", ["/repo/gen/dnschef.log"]],
    ["prowler aws -o gen/prowler -M csv json", ["/repo/gen/prowler"]],
    ["prowler aws --output-directory gen/prowler --output-filename report", ["/repo/gen/prowler", "/repo/gen/prowler/report"]],
    ["scoutsuite aws --report-dir gen/scout --report-name report", ["/repo/gen/scout"]],
    ["cloudfox aws all-checks -o gen/cloudfox", ["/repo/gen/cloudfox"]],
    ["kube-bench --json --outputfile gen/kube-bench.json", ["/repo/gen/kube-bench.json"]],
    ["afl-fuzz -i gen/seeds -o gen/afl-out ./target", ["/repo/gen/afl-out"]],
    ["afl-showmap -o gen/showmap.txt ./target", ["/repo/gen/showmap.txt"]],
    ["honggfuzz -i gen/seeds -W gen/hongg --report gen/hongg.report -- ./target", ["/repo/gen/hongg.report", "/repo/gen/hongg"]],
    ["sherlock alice -o gen/sherlock.txt", ["/repo/gen/sherlock.txt"]],
    ["sherlock alice bob --csv", ["/repo/alice.csv", "/repo/bob.csv"]],
    ["sherlock alice --xlsx", ["/repo/alice.xlsx"]],
    ["sherlock alice --folder-output gen/sherlock", ["/repo/gen/sherlock"]],
    ["h8mail -t alice@example.com -o gen/h8mail.txt", ["/repo/gen/h8mail.txt"]],
    ["rustscan -a example.com", []],
    ["arp-scan --localnet", []],
    ["fping -a -g 10.0.0.0/24", []],
    ["hping3 -S example.com", []],
    ["assetfinder example.com", []],
    ["waybackurls example.com", []],
    ["hakrawler -url https://example.com", []],
    ["notify -data gen/message.txt", []],
    ["bloodhound-python -d example.com -u admin -c All", []],
    ["responder -I eth0", []],
    ["ldapsearch -x -H ldap://dc.example.com", []],
    ["smbclient -L example.com", []],
    ["spiderfoot -s example.com -o json", []],
    ["wifite --kill", []],
    ["kismet -c wlan0", []],
    ["sudo nmap -oN gen/scan.txt example.com", ["/repo/gen/scan.txt"]],
    ["timeout 60 nuclei -u https://example.com -o gen/nuclei.txt", ["/repo/gen/nuclei.txt"]],
    ["pnpm exec nuclei -u https://example.com -o gen/nuclei.txt", ["/repo/gen/nuclei.txt"]],
    ["uv run sqlmap -u https://example.com/?id=1 --output-dir gen/sqlmap", ["/repo/gen/sqlmap"]],
    ["python3 -m sqlmap -u https://example.com/?id=1 --output-dir gen/sqlmap", ["/repo/gen/sqlmap"]],
    ["python3 -m sslyze --json_out gen/sslyze.json example.com", ["/repo/gen/sslyze.json"]],
    ["pnpm run nuclei", []],
    ["nuclei -u https://example.com -o $DEST", []],
    ["nuclei -u https://example.com -o https://example.com/out.txt", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
