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

describe("shellWrites terminal and session tools — spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\"", () => {
  it("counts the file a terminal, session or serial-console tool writes, and nothing for query, list, show, help, version or neighbouring-family runs", () => {
    expect(shellWrites("ansifilter -i session.txt -o gen/session.txt", "/repo")).toEqual(["/repo/gen/session.txt"]);
    expect(shellWrites("ansifilter --html --input=session.txt --output=gen/session.html", "/repo")).toEqual(["/repo/gen/session.html"]);
    expect(shellWrites("ansifilter --outdir gen/converted session.txt", "/repo")).toEqual(["/repo/gen/converted"]);
    expect(shellWrites("ansifilter -i session.txt", "/repo")).toEqual([]);
    expect(shellWrites("ansifilter --html session.txt", "/repo")).toEqual([]);
    expect(shellWrites("ansilove -o gen/art.png art.ans", "/repo")).toEqual(["/repo/gen/art.png"]);
    expect(shellWrites("ansilove -i -f amiga -o gen/art.png art.txt", "/repo")).toEqual(["/repo/gen/art.png"]);
    expect(shellWrites("ansilove art.ans", "/repo")).toEqual([]);
    expect(shellWrites("ansilove -s art.ans", "/repo")).toEqual([]);
    expect(shellWrites("minicom -C gen/capture.log", "/repo")).toEqual(["/repo/gen/capture.log"]);
    expect(shellWrites("minicom --capturefile=gen/capture.log -c on", "/repo")).toEqual(["/repo/gen/capture.log"]);
    expect(shellWrites("minicom -c on", "/repo")).toEqual([]);
    expect(shellWrites("minicom --capturefile-buffer-mode=L", "/repo")).toEqual([]);
    expect(shellWrites("picocom -b 115200 -g gen/serial.log /dev/ttyUSB0", "/repo")).toEqual(["/repo/gen/serial.log"]);
    expect(shellWrites("picocom --logfile gen/serial.log /dev/ttyUSB0", "/repo")).toEqual(["/repo/gen/serial.log"]);
    expect(shellWrites("picocom -b 115200 /dev/ttyUSB0", "/repo")).toEqual([]);
    expect(shellWrites("tio --log --log-file gen/serial.log /dev/ttyUSB0", "/repo")).toEqual(["/repo/gen/serial.log"]);
    expect(shellWrites("tio -L --log-directory gen/logs /dev/ttyUSB0", "/repo")).toEqual(["/repo/gen/logs"]);
    expect(shellWrites("tio --log /dev/ttyUSB0", "/repo")).toEqual([]);
    expect(shellWrites("tio --log-file gen/serial.log /dev/ttyUSB0", "/repo")).toEqual([]);
    expect(shellWrites("tio -l", "/repo")).toEqual([]);
    expect(shellWrites("xterm -l -lf gen/xterm.log", "/repo")).toEqual(["/repo/gen/xterm.log"]);
    expect(shellWrites("xterm -title term -l -lf gen/xterm.log -e bash", "/repo")).toEqual(["/repo/gen/xterm.log"]);
    expect(shellWrites("xterm -lf gen/xterm.log", "/repo")).toEqual([]);
    expect(shellWrites("xterm +l -lf gen/xterm.log", "/repo")).toEqual([]);
    expect(shellWrites("xterm -l", "/repo")).toEqual([]);
    expect(shellWrites("mintty -l gen/mintty.log", "/repo")).toEqual(["/repo/gen/mintty.log"]);
    expect(shellWrites("mintty --log gen/mintty.log -e bash", "/repo")).toEqual(["/repo/gen/mintty.log"]);
    expect(shellWrites("mintty --logfile gen/mintty.log", "/repo")).toEqual([]);
    expect(shellWrites("mintty -l -", "/repo")).toEqual([]);
    expect(shellWrites("putty -ssh host -sessionlog gen/putty.log", "/repo")).toEqual(["/repo/gen/putty.log"]);
    expect(shellWrites("putty -log gen/putty.log host", "/repo")).toEqual(["/repo/gen/putty.log"]);
    expect(shellWrites("putty -sshlog gen/ssh.log -sshrawlog gen/ssh-raw.log host", "/repo")).toEqual(["/repo/gen/ssh.log","/repo/gen/ssh-raw.log"]);
    expect(shellWrites("putty -load session -logoverwrite", "/repo")).toEqual([]);
    expect(shellWrites("putty host", "/repo")).toEqual([]);
    expect(shellWrites("st -o gen/st-io.log", "/repo")).toEqual(["/repo/gen/st-io.log"]);
    expect(shellWrites("stterm -f monospace -o gen/st-io.log -e bash", "/repo")).toEqual(["/repo/gen/st-io.log"]);
    expect(shellWrites("st -o -", "/repo")).toEqual([]);
    expect(shellWrites("st -v", "/repo")).toEqual([]);
    expect(shellWrites("tmux save-buffer gen/buffer.txt", "/repo")).toEqual(["/repo/gen/buffer.txt"]);
    expect(shellWrites("tmux save-buffer -b buffer0 -a gen/buffer.txt", "/repo")).toEqual(["/repo/gen/buffer.txt"]);
    expect(shellWrites("tmux -L work save-buffer gen/buffer.txt", "/repo")).toEqual(["/repo/gen/buffer.txt"]);
    expect(shellWrites("tmux save-buffer -", "/repo")).toEqual([]);
    expect(shellWrites("tmux load-buffer gen/buffer.txt", "/repo")).toEqual([]);
    expect(shellWrites("tmux list-buffers", "/repo")).toEqual([]);
    expect(shellWrites("tmux show-buffer", "/repo")).toEqual([]);
    expect(shellWrites("tmux capture-pane -p", "/repo")).toEqual([]);
    expect(shellWrites("tmux new-session -d -s work", "/repo")).toEqual([]);
    expect(shellWrites("zellij action dump-screen gen/screen.txt", "/repo")).toEqual(["/repo/gen/screen.txt"]);
    expect(shellWrites("zellij action dump-screen --full gen/screen.txt", "/repo")).toEqual(["/repo/gen/screen.txt"]);
    expect(shellWrites("zellij -s work action dump-screen gen/screen.txt", "/repo")).toEqual(["/repo/gen/screen.txt"]);
    expect(shellWrites("zellij action dump-screen", "/repo")).toEqual([]);
    expect(shellWrites("zellij action dump-layout", "/repo")).toEqual([]);
    expect(shellWrites("zellij --layout gen/layout.kdl", "/repo")).toEqual([]);
    expect(shellWrites("zellij setup --dump-config", "/repo")).toEqual([]);
    expect(shellWrites("dtach -n gen/session.sock bash", "/repo")).toEqual(["/repo/gen/session.sock"]);
    expect(shellWrites("dtach -c gen/session.sock bash", "/repo")).toEqual(["/repo/gen/session.sock"]);
    expect(shellWrites("dtach -A gen/session.sock bash", "/repo")).toEqual(["/repo/gen/session.sock"]);
    expect(shellWrites("dtach -a gen/session.sock", "/repo")).toEqual([]);
    expect(shellWrites("dtach -p gen/session.sock", "/repo")).toEqual([]);
    expect(shellWrites("terminalizer record gen/demo -k", "/repo")).toEqual(["/repo/gen/demo.yml"]);
    expect(shellWrites("terminalizer render demo -o gen/demo.gif", "/repo")).toEqual(["/repo/gen/demo.gif"]);
    expect(shellWrites("terminalizer render demo --output gen/demo.gif -q 80", "/repo")).toEqual(["/repo/gen/demo.gif"]);
    expect(shellWrites("terminalizer config", "/repo")).toEqual(["/repo/config.yml"]);
    expect(shellWrites("terminalizer play demo", "/repo")).toEqual([]);
    expect(shellWrites("terminalizer render demo", "/repo")).toEqual([]);
    expect(shellWrites("alacritty --socket gen/alacritty.sock", "/repo")).toEqual(["/repo/gen/alacritty.sock"]);
    expect(shellWrites("alacritty migrate -c gen/alacritty.toml", "/repo")).toEqual(["/repo/gen/alacritty.toml"]);
    expect(shellWrites("alacritty migrate --config-file gen/alacritty.toml", "/repo")).toEqual(["/repo/gen/alacritty.toml"]);
    expect(shellWrites("alacritty migrate --dry-run -c gen/alacritty.toml", "/repo")).toEqual([]);
    expect(shellWrites("alacritty --config-file gen/alacritty.toml", "/repo")).toEqual([]);
    expect(shellWrites("alacritty -o cursor.style=Beam", "/repo")).toEqual([]);
    expect(shellWrites("mate-terminal --save-config=gen/mate-terminal.conf", "/repo")).toEqual(["/repo/gen/mate-terminal.conf"]);
    expect(shellWrites("mate-terminal --save-config gen/mate-terminal.conf --window", "/repo")).toEqual(["/repo/gen/mate-terminal.conf"]);
    expect(shellWrites("mate-terminal --load-config=gen/mate-terminal.conf", "/repo")).toEqual([]);
    expect(shellWrites("mate-terminal --window", "/repo")).toEqual([]);
    expect(shellWrites("dvtm -s gen/status.fifo -c gen/cmd.fifo", "/repo")).toEqual(["/repo/gen/status.fifo","/repo/gen/cmd.fifo"]);
    expect(shellWrites("dvtm -m ^g bash", "/repo")).toEqual([]);
    expect(shellWrites("dvtm -v", "/repo")).toEqual([]);
    expect(shellWrites("timeout 60 minicom -C gen/capture.log", "/repo")).toEqual(["/repo/gen/capture.log"]);
    expect(shellWrites("sudo tio --log --log-file gen/serial.log /dev/ttyUSB0", "/repo")).toEqual(["/repo/gen/serial.log"]);
    expect(shellWrites("npx terminalizer render demo -o gen/demo.gif", "/repo")).toEqual(["/repo/gen/demo.gif"]);
    expect(shellWrites("ansifilter -i session.txt -o gen/session.txt > gen/log.txt", "/repo")).toEqual(["/repo/gen/log.txt","/repo/gen/session.txt"]);
    expect(shellWrites("picocom -g gen/serial.log /dev/ttyUSB0 | tee gen/tee.log", "/repo")).toEqual(["/repo/gen/serial.log","/repo/gen/tee.log"]);
    expect(shellWrites("tmux save-buffer gen/buffer.txt && zellij action dump-screen gen/screen.txt", "/repo")).toEqual(["/repo/gen/buffer.txt","/repo/gen/screen.txt"]);
    expect(shellWrites("asciinema rec gen/cast.cast", "/repo")).toEqual([]);
    expect(shellWrites("screen -L -Logfile gen/screen.log", "/repo")).toEqual([]);
    expect(shellWrites("script gen/typescript", "/repo")).toEqual([]);
    expect(shellWrites("ttyrec gen/ttyrec", "/repo")).toEqual([]);
    expect(shellWrites("termtosvg -o gen/out.svg", "/repo")).toEqual([]);
    expect(shellWrites("agg gen/cast.cast gen/out.gif", "/repo")).toEqual([]);
    expect(shellWrites("vhs gen/demo.tape", "/repo")).toEqual([]);
    expect(shellWrites("freeze -o gen/out.png gen/code.txt", "/repo")).toEqual([]);
    expect(shellWrites("aha -f session.txt", "/repo")).toEqual([]);
    expect(shellWrites("kitty --session gen/session.conf", "/repo")).toEqual([]);
    expect(shellWrites("wezterm cli get-text", "/repo")).toEqual([]);
    expect(shellWrites("gnome-terminal --load-config=gen/config", "/repo")).toEqual([]);
    expect(shellWrites("konsole --tabs-from-file gen/tabs.txt", "/repo")).toEqual([]);
    expect(shellWrites("terminator -g gen/config", "/repo")).toEqual([]);
    expect(shellWrites("abduco -n work bash", "/repo")).toEqual([]);
    expect(shellWrites("miniterm /dev/ttyUSB0 115200", "/repo")).toEqual([]);
    expect(shellWrites("npm install", "/repo")).toEqual([]);
    expect(shellWrites("gcc -o gen/app gen/main.c", "/repo")).toEqual([]);
    expect(shellWrites("pandoc -o gen/out.pdf gen/in.md", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -i gen/in.mp4 gen/out.mp4", "/repo")).toEqual([]);
    expect(shellWrites("curl -o gen/file https://example.com/file", "/repo")).toEqual([]);
    expect(shellWrites("scanimage --format=png -o gen/scan.png", "/repo")).toEqual([]);
    expect(shellWrites("promptfoo eval -o gen/results.json", "/repo")).toEqual([]);
    expect(shellWrites("marimo export html notebook.py -o gen/notebook.html", "/repo")).toEqual([]);
    expect(shellWrites("chef generate cookbook gen/cookbook", "/repo")).toEqual([]);
    expect(shellWrites("adb push gen/file /sdcard/file", "/repo")).toEqual([]);
    expect(shellWrites("minicom -C $CAPTURE", "/repo")).toEqual([]);
    expect(shellWrites("tmux save-buffer gen/*.txt", "/repo")).toEqual([]);
  });
});
