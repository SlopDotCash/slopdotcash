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

describe("shellWrites electronics tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file an electronics design tool writes", () => {
    const cases: [string, string[]][] = [
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["tee gen/f", ["/repo/gen/f"]],
    ["ngspice -b -o gen/run.log -r gen/run.raw gen/in.cir", ["/repo/gen/run.log", "/repo/gen/run.raw"]],
    ["ngspice --batch --output=gen/run.log --rawfile=gen/run.raw gen/in.cir", ["/repo/gen/run.log", "/repo/gen/run.raw"]],
    ["ngspice -b gen/in.cir", []],
    ["xyce -l gen/run.log gen/in.cir", ["/repo/gen/run.log"]],
    ["xyce gen/in.cir", ["/repo/gen/in.prn"]],
    ["gnucap -b gen/in.ckt", []],
    ["hspice -i gen/in.sp -o gen/run", ["/repo/gen/run"]],
    ["spectre gen/in.scs +escchars +log gen/psf/spectre.out -format psfxl -raw gen/psf", ["/repo/gen/psf/spectre.out", "/repo/gen/psf"]],
    ["spectre gen/in.scs", ["/repo/gen/in.raw"]],
    ["spectre -64 gen/in.scs +log gen/spectre.out", ["/repo/gen/spectre.out"]],
    ["eldo -o gen/run.out gen/in.cir", ["/repo/gen/run.out"]],
    ["smartspice -b -o gen/run.raw gen/in.sp", ["/repo/gen/run.raw"]],
    ["ltspice -b gen/amp.asc", ["/repo/gen/amp.raw", "/repo/gen/amp.log"]],
    ["ltspice gen/amp.asc", []],
    ["nec2c -i gen/ant.nec -o gen/ant.out", ["/repo/gen/ant.out"]],
    ["ansysedt -ng -BatchSolve gen/ant.aedt", ["/repo/gen/ant.aedtresults"]],
    ["iverilog -o gen/sim.vvp -s top gen/top.v gen/tb.v", ["/repo/gen/sim.vvp"]],
    ["iverilog -g2012 -I gen/inc -D SYNTH gen/top.v", ["/repo/a.out"]],
    ["iverilog -tnull gen/top.v", []],
    ["iverilog -E gen/top.v", []],
    ["vvp gen/sim.vvp -l gen/sim.log", ["/repo/gen/sim.log"]],
    ["vvp gen/sim.vvp", []],
    ["verilator --cc --Mdir gen/obj gen/top.sv", ["/repo/gen/obj"]],
    ["verilator --binary -j 4 --top-module top gen/top.sv", ["/repo/obj_dir"]],
    ["verilator --binary -o sim --Mdir gen/obj gen/top.sv", ["/repo/gen/obj", "/repo/gen/obj/sim"]],
    ["verilator --cc -O3 gen/top.sv", ["/repo/obj_dir"]],
    ["verilator --lint-only -Wall gen/top.sv", []],
    ["verilator -E gen/top.sv", []],
    ["ghdl -a --workdir=gen/work gen/top.vhd", ["/repo/gen/work"]],
    ["ghdl -a gen/top.vhd", ["/repo"]],
    ["ghdl -e -o gen/top_sim top", ["/repo/gen/top_sim"]],
    ["ghdl -e top", ["/repo/top"]],
    ["ghdl -r top --vcd=gen/wave.vcd --stop-time=1us", ["/repo/gen/wave.vcd"]],
    ["ghdl -r top --wave=gen/wave.ghw", ["/repo/gen/wave.ghw"]],
    ["nvc -a --work=gen/work gen/top.vhd", ["/repo/gen/work"]],
    ["nvc -r top --wave=gen/wave.fst", ["/repo/gen/wave.fst"]],
    ["xrun -64bit -sv -logfile gen/xrun.log -top top gen/top.sv", ["/repo/gen/xrun.log"]],
    ["xrun -sv gen/top.sv", ["/repo/xrun.log"]],
    ["irun -logfile gen/irun.log gen/top.v", ["/repo/gen/irun.log"]],
    ["ncverilog gen/top.v", ["/repo/ncverilog.log"]],
    ["ncvlog -work gen/lib gen/top.v", ["/repo/ncvlog.log", "/repo/gen/lib"]],
    ["ncelab -snapshot top -logfile gen/elab.log", ["/repo/gen/elab.log"]],
    ["ncsim top -input gen/run.tcl", ["/repo/ncsim.log"]],
    ["vcs -full64 -sverilog -o gen/simv -l gen/vcs.log gen/top.sv", ["/repo/gen/simv", "/repo/gen/vcs.log"]],
    ["vcs -sverilog gen/top.sv", ["/repo/simv"]],
    ["vcs -timescale 1ns/1ps -o gen/simv -l gen/vcs.log gen/top.sv", ["/repo/gen/simv", "/repo/gen/vcs.log"]],
    ["vsim -c -do gen/run.do -wlf gen/wave.wlf -log gen/vsim.log top", ["/repo/gen/vsim.log", "/repo/gen/wave.wlf"]],
    ["vsim -c top", ["/repo/transcript", "/repo/vsim.wlf"]],
    ["vlog -work gen/lib gen/top.sv", ["/repo/gen/lib"]],
    ["vlog gen/top.sv", ["/repo/work"]],
    ["vcom -2008 -work gen/lib gen/top.vhd", ["/repo/gen/lib"]],
    ["vlib gen/lib", ["/repo/gen/lib"]],
    ["slang --lint-only gen/top.sv", []],
    ["slang --ast-json gen/ast.json gen/top.sv", ["/repo/gen/ast.json"]],
    ["sv2v -w gen/out.v gen/in.sv", ["/repo/gen/out.v"]],
    ["sv2v gen/in.sv", []],
    ["surelog -parse -o gen/slpp -l gen/surelog.log gen/top.sv", ["/repo/gen/slpp", "/repo/gen/surelog.log"]],
    ["yosys -q -p 'synth_ice40 -top blink -json gen/blink.json' gen/blink.v", ["/repo/gen/blink.json"]],
    ["yosys -p 'read_verilog gen/top.v; synth -top top; write_verilog gen/netlist.v' -l gen/yosys.log", ["/repo/gen/yosys.log", "/repo/gen/netlist.v"]],
    ["yosys -o gen/netlist.blif -b blif gen/top.v", ["/repo/gen/netlist.blif"]],
    ["yosys -s gen/run.ys", []],
    ["abc -c 'read gen/in.blif; strash; write gen/out.blif'", ["/repo/gen/out.blif"]],
    ["genus -files gen/run.tcl -log gen/genus", ["/repo/gen/genus.log", "/repo/gen/genus.cmd"]],
    ["genus -files gen/run.tcl", ["/repo/genus.log", "/repo/genus.cmd"]],
    ["innovus -init gen/run.tcl -log gen/innovus.log", ["/repo/gen/innovus.log", "/repo/gen/innovus.cmd"]],
    ["innovus -no_gui", ["/repo/innovus.log", "/repo/innovus.cmd"]],
    ["tempus -files gen/run.tcl", ["/repo/tempus.log", "/repo/tempus.cmd"]],
    ["voltus -files gen/run.tcl -log gen/voltus", ["/repo/gen/voltus.log", "/repo/gen/voltus.cmd"]],
    ["dc_shell -f gen/run.tcl -output_log_file gen/dc.log", ["/repo/gen/dc.log"]],
    ["dc_shell -f gen/run.tcl", ["/repo/command.log"]],
    ["pt_shell -f gen/run.tcl", ["/repo/command.log"]],
    ["fm_shell -f gen/run.tcl -output_log_file gen/fm.log", ["/repo/gen/fm.log"]],
    ["icc2_shell -f gen/run.tcl", ["/repo/command.log"]],
    ["fusion_compiler -f gen/run.tcl -output_log_file gen/fc.log", ["/repo/gen/fc.log"]],
    ["lec -nogui -dofile gen/run.do", ["/repo/lec.log"]],
    ["jg -batch gen/run.tcl", ["/repo/jgproject"]],
    ["spyglass -project gen/sg -batch", ["/repo/gen/sg"]],
    ["openroad -exit -log gen/openroad.log -metrics gen/metrics.json gen/run.tcl", ["/repo/gen/openroad.log", "/repo/gen/metrics.json"]],
    ["openroad -exit gen/run.tcl", []],
    ["sta -exit gen/run.tcl", []],
    ["vivado -mode batch -source gen/run.tcl", ["/repo/vivado.log", "/repo/vivado.jou"]],
    ["vivado -mode batch -source gen/run.tcl -log gen/vivado.log -journal gen/vivado.jou", ["/repo/gen/vivado.log", "/repo/gen/vivado.jou"]],
    ["vivado -mode batch -source gen/run.tcl -nolog -nojournal", []],
    ["vivado -mode batch -source gen/run.tcl -nolog", ["/repo/vivado.jou"]],
    ["xvlog gen/top.v", ["/repo/xvlog.log"]],
    ["xvhdl gen/top.vhd", ["/repo/xvhdl.log"]],
    ["xelab top -s top_sim", ["/repo/xelab.log", "/repo/xsim.dir/top_sim"]],
    ["xsim top_sim -tclbatch gen/run.tcl -wdb gen/wave.wdb", ["/repo/gen/wave.wdb", "/repo/xsim.log"]],
    ["quartus_map gen/top.qpf", ["/repo/gen/output_files/top.map.rpt"]],
    ["quartus_fit --part=5CSEBA6U23I7 gen/top.qpf", ["/repo/gen/output_files/top.fit.rpt"]],
    ["quartus_asm gen/top.qpf", ["/repo/gen/output_files/top.asm.rpt", "/repo/gen/output_files/top.sof"]],
    ["quartus_sta gen/top.qpf", ["/repo/gen/output_files/top.sta.rpt"]],
    ["quartus_map -c rev2 gen/top.qpf", ["/repo/gen/output_files/rev2.map.rpt"]],
    ["quartus_sh --flow compile gen/top.qpf", ["/repo/gen/output_files/top.flow.rpt", "/repo/gen/output_files/top.sof"]],
    ["quartus_sh -t gen/run.tcl", []],
    ["quartus_pgm -m jtag -o 'p;gen/top.sof'", []],
    ["nextpnr-ice40 --up5k --package sg48 --json gen/blink.json --pcf gen/blink.pcf --asc gen/blink.asc --freq 12", ["/repo/gen/blink.asc"]],
    ["nextpnr-ecp5 --85k --package CABGA381 --json gen/blink.json --lpf gen/blink.lpf --textcfg gen/blink.config", ["/repo/gen/blink.config"]],
    ["nextpnr-gowin --device GW1N-LV9QN88PC6/I5 --json gen/blink.json --write gen/pnr.json", ["/repo/gen/pnr.json"]],
    ["nextpnr-nexus --device LIFCL-40 --json gen/blink.json --fasm gen/blink.fasm", ["/repo/gen/blink.fasm"]],
    ["nextpnr-ecp5 --json gen/blink.json --report gen/report.json --log gen/nextpnr.log", ["/repo/gen/report.json", "/repo/gen/nextpnr.log"]],
    ["arachne-pnr -d 5k -p gen/blink.pcf -o gen/blink.asc gen/blink.blif", ["/repo/gen/blink.asc"]],
    ["icepack gen/blink.asc gen/blink.bin", ["/repo/gen/blink.bin"]],
    ["ecppack --compress gen/blink.config gen/blink.bit", ["/repo/gen/blink.bit"]],
    ["ecppack --svf gen/blink.svf gen/blink.config gen/blink.bit", ["/repo/gen/blink.svf", "/repo/gen/blink.bit"]],
    ["ecpbram --input gen/in.config --output gen/out.config --from gen/old.hex --to gen/new.hex", ["/repo/gen/out.config"]],
    ["gowin_pack -d GW1N-9 -o gen/blink.fs gen/pnr.json", ["/repo/gen/blink.fs"]],
    ["diamondc gen/run.tcl", []],
    ["gw_sh gen/run.tcl", []],
    ["kicad-cli pcb export gerbers --output gen/gerbers/ --layers F.Cu,B.Cu gen/board.kicad_pcb", ["/repo/gen/gerbers"]],
    ["kicad-cli pcb export drill -o gen/gerbers/ --format excellon gen/board.kicad_pcb", ["/repo/gen/gerbers"]],
    ["kicad-cli pcb export pos --format csv -o gen/pos.csv gen/board.kicad_pcb", ["/repo/gen/pos.csv"]],
    ["kicad-cli pcb export step -o gen/board.step gen/board.kicad_pcb", ["/repo/gen/board.step"]],
    ["kicad-cli pcb export pdf -o gen/board.pdf gen/board.kicad_pcb", ["/repo/gen/board.pdf"]],
    ["kicad-cli sch export pdf -o gen/sch.pdf gen/board.kicad_sch", ["/repo/gen/sch.pdf"]],
    ["kicad-cli sch export netlist --format spice -o gen/board.net gen/board.kicad_sch", ["/repo/gen/board.net"]],
    ["kicad-cli sch export bom --fields Value,Reference -o gen/bom.csv gen/board.kicad_sch", ["/repo/gen/bom.csv"]],
    ["kicad-cli pcb drc --format json -o gen/drc.json gen/board.kicad_pcb", ["/repo/gen/drc.json"]],
    ["kicad-cli sch erc --exit-code-violations -o gen/erc.rpt gen/board.kicad_sch", ["/repo/gen/erc.rpt"]],
    ["kicad-cli pcb export gerbers gen/board.kicad_pcb", ["/repo"]],
    ["kicad-cli version", []],
    ["kikit panelize --layout 'grid; rows: 2; cols: 2' gen/board.kicad_pcb gen/panel.kicad_pcb", ["/repo/gen/panel.kicad_pcb"]],
    ["kikit fab jlcpcb --output gen/fab gen/board.kicad_pcb", ["/repo/gen/fab"]],
    ["gerbv -x png -o gen/board.png gen/board.gbr", ["/repo/gen/board.png"]],
    ["gerbv -x rs274x --output gen/board.gbr gen/in.gbr", ["/repo/gen/board.gbr"]],
    ["eagle -X -dGERBER_RS274X -o gen/board.ger gen/board.brd", ["/repo/gen/board.ger"]],
    ["eagle gen/board.brd", []],
    ["gnetlist -g spice-sdb -o gen/board.net gen/board.sch", ["/repo/gen/board.net"]],
    ["pcb -x gerber --gerberfile gen/board gen/board.pcb", ["/repo/gen/board"]],
    ["pcb-rnd -x png --outfile gen/board.png gen/board.pcb", ["/repo/gen/board.png"]],
    ["fritzing -gerber gen/gerbers gen/board.fzz", ["/repo/gen/gerbers"]],
    ["pcb2gcode --output-dir gen/gcode --front gen/board-F.Cu.gbr --back gen/board-B.Cu.gbr", ["/repo/gen/gcode"]],
    ["strm2gds gen/in.oas gen/out.gds", ["/repo/gen/out.gds"]],
    ["strm2oas gen/in.gds gen/out.oas", ["/repo/gen/out.oas"]],
    ["strmxor gen/a.gds gen/b.gds gen/diff.gds", ["/repo/gen/diff.gds"]],
    ["netgen -batch lvs gen/a.spice gen/b.spice gen/setup.tcl gen/lvs.out", ["/repo/gen/lvs.out"]],
    ["esptool --chip esp32 --port /dev/ttyUSB0 read_flash 0 0x400000 gen/flash.bin", ["/repo/gen/flash.bin"]],
    ["esptool.py -p /dev/ttyUSB0 -b 460800 read_flash 0 ALL gen/flash.bin", ["/repo/gen/flash.bin"]],
    ["esptool write_flash 0x10000 gen/app.bin", []],
    ["esptool merge_bin -o gen/merged.bin --flash_size 4MB 0x1000 gen/boot.bin 0x10000 gen/app.bin", ["/repo/gen/merged.bin"]],
    ["esptool --chip esp32 elf2image -o gen/app.bin gen/app.elf", ["/repo/gen/app.bin"]],
    ["esptool --chip esp8266 elf2image gen/app.elf", ["/repo/gen/app.elf-0x00000.bin", "/repo/gen/app.elf-0x40000.bin"]],
    ["esptool dump_mem 0x40000000 65536 gen/iram.bin", ["/repo/gen/iram.bin"]],
    ["esptool read_mac", []],
    ["avrdude -p atmega328p -c arduino -P /dev/ttyUSB0 -U flash:r:gen/dump.hex:i", ["/repo/gen/dump.hex"]],
    ["avrdude -p atmega328p -c arduino -U flash:w:gen/app.hex:i", []],
    ["avrdude -p atmega328p -c usbasp -l gen/avrdude.log -U eeprom:r:gen/eeprom.hex:i", ["/repo/gen/avrdude.log", "/repo/gen/eeprom.hex"]],
    ["flashrom -p internal -r gen/bios.bin", ["/repo/gen/bios.bin"]],
    ["flashrom -p internal -w gen/bios.bin", []],
    ["flashrom -p internal -o gen/flashrom.log -r gen/bios.bin", ["/repo/gen/bios.bin", "/repo/gen/flashrom.log"]],
    ["stm32flash -r gen/dump.bin /dev/ttyUSB0", ["/repo/gen/dump.bin"]],
    ["stm32flash -w gen/app.bin /dev/ttyUSB0", []],
    ["bossac --read=gen/dump.bin -p /dev/ttyACM0", ["/repo/gen/dump.bin"]],
    ["picotool save gen/dump.uf2", ["/repo/gen/dump.uf2"]],
    ["picotool load gen/app.uf2", []],
    ["dfu-util -a 0 -U gen/dump.bin", ["/repo/gen/dump.bin"]],
    ["dfu-util -a 0 -D gen/app.bin", []],
    ["openFPGALoader -b ulx3s --dump-flash gen/flash.bin", ["/repo/gen/flash.bin"]],
    ["openFPGALoader -b ulx3s gen/blink.bit", []],
    ["openocd -f gen/board.cfg -l gen/openocd.log -c 'init; shutdown'", ["/repo/gen/openocd.log"]],
    ["sigrok-cli -d fx2lafw --samples 1m -o gen/capture.sr", ["/repo/gen/capture.sr"]],
    ["sigrok-cli -i gen/capture.sr -O vcd -o gen/capture.vcd", ["/repo/gen/capture.vcd"]],
    ["sigrok-cli -i gen/capture.sr -O vcd", []],
    ["iceprog gen/blink.bin", []],
    ["gtkwave gen/wave.vcd", []],
    ["conda run -n eda yosys -p 'synth_ice40 -json gen/blink.json' gen/blink.v", ["/repo/gen/blink.json"]],
    ["uvx --from esptool esptool read_flash 0 0x100000 gen/flash.bin", ["/repo/gen/flash.bin"]],
    ["python3 esptool.py merge_bin -o gen/merged.bin 0x0 gen/app.bin", ["/repo/gen/merged.bin"]],
    ["xvfb-run -a kicad-cli pcb export gerbers -o gen/gerbers gen/board.kicad_pcb", ["/repo/gen/gerbers"]],
    ["xvfb-run -e gen/xvfb.log -a kicad-cli sch export pdf -o gen/sch.pdf gen/board.kicad_sch", ["/repo/gen/xvfb.log", "/repo/gen/sch.pdf"]],
    ["timeout 600 vivado -mode batch -source gen/run.tcl -nolog -nojournal", []],
    ["pnpm exec verilator --cc gen/top.sv", ["/repo/obj_dir"]],
    ["pnpm run synth", []],
    ["sudo flashrom -p internal -r gen/bios.bin", ["/repo/gen/bios.bin"]],
    ["yosys --help", []],
    ["vivado -version", []],
    ["kicad-cli pcb export gerbers -o $DEST gen/board.kicad_pcb", []],
    ["icepack gen/blink.asc https://example.com/blink.bin", []],
    ["ngspice -b -o - gen/in.cir", []],
    ["constructor gen/in.cir", []],
    ["ngspice --constructor gen/x -b gen/in.cir", []],
    ["verilator --constructor gen/x --lint-only gen/top.sv", []],
    ["echo yosys", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });

  it("reads --help and --dry-run as a setting's value or an operand, not as a request", () => {
    const cases: [string, string[]][] = [
    ["ngspice -b -o --help gen/in.cir", ["/repo/--help"]],
    ["ngspice -b --output --dry-run gen/in.cir", ["/repo/--dry-run"]],
    ["ngspice --output=--help gen/in.cir", ["/repo/--help"]],
    ["ngspice -bo --help gen/in.cir", ["/repo/--help"]],
    ["nextpnr-ecp5 --json --dry-run --textcfg gen/out.config", ["/repo/gen/out.config"]],
    ["vivado -mode batch -log --help -nojournal", ["/repo/--help"]],
    ["yosys -l --dry-run -p 'synth_ice40 -json gen/blink.json' gen/blink.v", ["/repo/--dry-run", "/repo/gen/blink.json"]],
    ["iverilog -- --help", ["/repo/a.out"]],
    ["ngspice -b -o gen/run.log -- --help", ["/repo/gen/run.log"]],
    ["ngspice -b --help gen/in.cir", []],
    ["verilator --cc --help gen/top.sv", []],
    ["kicad-cli pcb export gerbers --help gen/board.kicad_pcb", []],
    ["nextpnr-ecp5 --json gen/in.json --dry-run --textcfg gen/out.config", []],
    ["vivado -mode batch --help", []],
    ["yosys --help", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });

  it("reads a runner's attached short-option values", () => {
    const cases: [string, string[]][] = [
    ["xvfb-run -egen/xvfb.log -a kicad-cli sch export pdf -o gen/sch.pdf gen/board.kicad_sch", ["/repo/gen/xvfb.log", "/repo/gen/sch.pdf"]],
    ["xvfb-run -e=gen/xvfb.log kicad-cli sch export pdf -o gen/sch.pdf gen/board.kicad_sch", ["/repo/gen/xvfb.log", "/repo/gen/sch.pdf"]],
    ["xvfb-run -ae gen/xvfb.log kicad-cli sch export pdf -o gen/sch.pdf gen/board.kicad_sch", ["/repo/gen/xvfb.log", "/repo/gen/sch.pdf"]],
    ["xvfb-run --error-file=gen/xvfb.log kicad-cli sch export pdf -o gen/sch.pdf gen/board.kicad_sch", ["/repo/gen/xvfb.log", "/repo/gen/sch.pdf"]],
    ["timeout -sKILL 600 vivado -mode batch -source gen/run.tcl", ["/repo/vivado.log", "/repo/vivado.jou"]],
    ["timeout -k5s 600 vivado -mode batch -source gen/run.tcl", ["/repo/vivado.log", "/repo/vivado.jou"]],
    ["timeout -vsKILL -k 5s 600 vivado -mode batch -source gen/run.tcl -nolog -nojournal", []],
    ["timeout --signal=KILL --kill-after=5s 600 vivado -mode batch -source gen/run.tcl", ["/repo/vivado.log", "/repo/vivado.jou"]],
    ["conda run -neda yosys -p 'synth_ice40 -json gen/blink.json' gen/blink.v", ["/repo/gen/blink.json"]],
    ["conda run --name=eda yosys -p 'synth_ice40 -json gen/blink.json' gen/blink.v", ["/repo/gen/blink.json"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });

  it("reads a tool run as a Python module or a Java class", () => {
    const cases: [string, string[]][] = [
    ["python3 -m esptool merge_bin -o gen/merged.bin 0x0 gen/app.bin", ["/repo/gen/merged.bin"]],
    ["python3 -mesptool read_flash 0 0x100000 gen/flash.bin", ["/repo/gen/flash.bin"]],
    ["python3 -u -m esptool read_flash 0 0x100000 gen/flash.bin", ["/repo/gen/flash.bin"]],
    ["python3 -X dev -m esptool read_flash 0 0x100000 gen/flash.bin", ["/repo/gen/flash.bin"]],
    ["python3 -u esptool.py merge_bin -o gen/merged.bin 0x0 gen/app.bin", ["/repo/gen/merged.bin"]],
    ["python3 -m pip install esptool", []],
    ["python3 -c 'import esptool'", []],
    ["java -cp gen/eda.jar com.example.Icepack gen/blink.asc gen/blink.bin", ["/repo/gen/blink.bin"]],
    ["java -classpath gen/eda.jar com.example.Icepack gen/blink.asc gen/blink.bin", ["/repo/gen/blink.bin"]],
    ["java --class-path gen/eda.jar -Deda.home=gen com.example.Icepack gen/blink.asc gen/blink.bin", ["/repo/gen/blink.bin"]],
    ["java -cp gen/eda.jar com.example.Main gen/blink.asc gen/blink.bin", []],
    ["java -jar gen/icepack.jar gen/blink.asc gen/blink.bin", ["/repo/gen/blink.bin"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });

  it("stays silent on a name only the shell can resolve, quoted or not", () => {
    // The tokenizer keeps no record of the quoting, so a literal `$` cannot be told from an expansion:
    // a `$` name is dropped rather than resolved to a file that may not be the one named.
    expect(shellWrites("kicad-cli pcb export gerbers -o 'gen/$top.log' gen/board.kicad_pcb", "/repo")).toEqual([]);
    expect(shellWrites("kicad-cli pcb export gerbers -o gen/top.log gen/board.kicad_pcb", "/repo")).toEqual(["/repo/gen/top.log"]);
  });
});
