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

describe(`shellWrites radio and SDR tools (spec/contributor/workflow.md, "Story: Ship useful work through the project's repository")`, () => {
  it("counts the file a radio, SDR or satellite-reception tool writes", () => {
    const cases: [string, string[]][] = [
    ["rtl_sdr -f 433920000 -s 1024000 -g 20 -n 5000000 gen/capture.iq", ["/repo/gen/capture.iq"]],
    ["rtl_sdr --help gen/capture.iq", []],
    ["rtl_sdr -f 433920000 $OUT", []],
    ["rtl_fm -f 100.1M -M wbfm -s 200k -r 48k gen/audio.raw", ["/repo/gen/audio.raw"]],
    ["rtl_fm -f 100.1M -M wbfm -s 200k -r 48k -", []],
    ["rtl_power -f 433M:434M:25k -g 20 -i 10 -e 60s gen/survey.csv", ["/repo/gen/survey.csv"]],
    ["rtl_power -f 433M:434M:25k -", []],
    ["rtl_433 -f 433920000 -F json:gen/log.json -w gen/stream.cu8", ["/repo/gen/stream.cu8", "/repo/gen/log.json"]],
    ["rtl_433 -F csv:gen/log.csv", ["/repo/gen/log.csv"]],
    ["rtl_433 -W gen/stream.cu8", ["/repo/gen/stream.cu8"]],
    ["rtl_433 -S all", ["/repo"]],
    ["rtl_433 -S none", []],
    ["rtl_433 -F mqtt:localhost:1883", []],
    ["rtl_433 -F syslog:127.0.0.1:1514", []],
    ["rtl_433 -F json:-", []],
    ["rtl_433 -r gen/input.cu8", []],
    ["rtl_433 -V", []],
    ["rtl_ais -o gen/ais.log", ["/repo/gen/ais.log"]],
    ["rtl_ais -n", []],
    ["AIS-catcher -d 0 -o gen/ais.log", ["/repo/gen/ais.log"]],
    ["AIS-catcher -N 8100", []],
    ["dump1090 --write-json gen/data", ["/repo/gen/data"]],
    ["dump1090 --net --net-ro-port 30003", []],
    ["dump1090 --write-json https://example.com/data", []],
    ["dump1090-fa --uuid-file gen/uuid", ["/repo/gen/uuid"]],
    ["dump1090-mutability --write-state gen/state.json", ["/repo/gen/state.json"]],
    ["readsb --write-json=gen/data --write-globe-history gen/history", ["/repo/gen/data", "/repo/gen/history"]],
    ["readsb --net --gain 40", []],
    ["dump978 --write-json gen/data", ["/repo/gen/data"]],
    ["dump978-fa --write-json gen/data", ["/repo/gen/data"]],
    ["uat2json gen/data", ["/repo/gen/data"]],
    ["beast-splitter --connect localhost:30005 --listen 30006 --status-json gen/status.json", ["/repo/gen/status.json"]],
    ["beast-splitter --connect localhost:30005 --listen 30006", []],
    ["modesdeco2 --outFile gen/out.sbs", ["/repo/gen/out.sbs"]],
    ["modesmixer2 --logfile gen/mixer.log", ["/repo/gen/mixer.log"]],
    ["modesdeco2 --outServer 30003", []],
    ["hackrf_transfer -r gen/capture.iq -f 433920000 -s 2000000", ["/repo/gen/capture.iq"]],
    ["hackrf_transfer -t gen/capture.iq -f 433920000 -s 2000000", []],
    ["hackrf_transfer -r - -f 433920000", []],
    ["hackrf_sweep -f 433:434 -w 100000 -r gen/sweep.csv", ["/repo/gen/sweep.csv"]],
    ["hackrf_sweep -f 433:434 -w 100000", []],
    ["hackrf_spiflash -r gen/flash.bin", ["/repo/gen/flash.bin"]],
    ["hackrf_spiflash -w gen/flash.bin", []],
    ["airspy_rx -f 1090 -r gen/adsb.air", ["/repo/gen/adsb.air"]],
    ["airspyhf_rx -f 14074000 -r gen/hf.iq", ["/repo/gen/hf.iq"]],
    ["bladeRF-cli -e \"rx config file=gen/capture.bin format=bin n=2000000; rx start\"", ["/repo/gen/capture.bin"]],
    ["bladeRF-cli -e \"tx config file=gen/signal.bin; tx start\"", []],
    ["bladeRF-cli -s gen/script.txt", []],
    ["bladerf-cli -e \"rx config file=gen/cap.bin\"", ["/repo/gen/cap.bin"]],
    ["mirisdr -f 433920000 gen/capture.iq", ["/repo/gen/capture.iq"]],
    ["rtl_eeprom -r gen/eeprom.bin", ["/repo/gen/eeprom.bin"]],
    ["rtl_eeprom -w gen/eeprom.bin", []],
    ["gnuradio-companion gen/flow.grc", ["/repo/gen/flow.grc"]],
    ["gnuradio-companion", []],
    ["grcc -o gen/out gen/flow.grc", ["/repo/gen/out"]],
    ["grcc gen/flow.grc", ["/repo"]],
    ["grcc --help gen/flow.grc", []],
    ["grcc -o $OUT gen/flow.grc", []],
    ["gr_modtool newmod howto", ["/repo/gr-howto"]],
    ["gr_modtool newmod gr-howto", ["/repo/gr-howto"]],
    ["gr_modtool add square_ff", ["/repo"]],
    ["gr_modtool makeyaml square_ff", ["/repo"]],
    ["gr_modtool rename old_block new_block", ["/repo"]],
    ["gr_modtool rm square_ff", ["/repo"]],
    ["gr_modtool info howto", []],
    ["gr_filter_design gen/filter.fir", ["/repo/gen/filter.fir"]],
    ["gr_filter_design -o gen/filter.fir", ["/repo/gen/filter.fir"]],
    ["gr_filter_design", []],
    ["volk_profile --json gen/volk.json", ["/repo/gen/volk.json"]],
    ["volk_profile", []],
    ["rx_sdr -f 433920000 -s 1024000 gen/capture.iq", ["/repo/gen/capture.iq"]],
    ["rx_fm -f 100.1M -M wbfm gen/audio.raw", ["/repo/gen/audio.raw"]],
    ["rx_power -f 433M:434M:25k gen/survey.csv", ["/repo/gen/survey.csv"]],
    ["rx_tee gen/a.iq gen/b.iq", ["/repo/gen/a.iq", "/repo/gen/b.iq"]],
    ["urh_cli -rx -d HackRF -f 433920000 -s 2000000 -file gen/capture.complex", ["/repo/gen/capture.complex"]],
    ["urh_cli -tx -d HackRF -f 433920000 -file gen/capture.complex", []],
    ["sdrangel --config gen/sdrangel.conf", ["/repo/gen/sdrangel.conf"]],
    ["sdrangel --log gen/sdrangel.log", ["/repo/gen/sdrangel.log"]],
    ["sdrangel --headless", []],
    ["gqrx -c gen/gqrx.conf", ["/repo/gen/gqrx.conf"]],
    ["gqrx", []],
    ["sdrpp -r gen/sdrpp-root", ["/repo/gen/sdrpp-root"]],
    ["sdrpp -s", []],
    ["cubicsdr -c gen/cubic.conf", ["/repo/gen/cubic.conf"]],
    ["PothosFlow gen/topology.pth", ["/repo/gen/topology.pth"]],
    ["acarsdec -o gen/acars.log -f 131550000", ["/repo/gen/acars.log"]],
    ["vdlm2dec -o gen/vdl.log", ["/repo/gen/vdl.log"]],
    ["acarsdeco2 --outFile gen/acars.sbs", ["/repo/gen/acars.sbs"]],
    ["dumpvdl2 --output decoded:text:file:path=gen/vdl2.log", ["/repo/gen/vdl2.log"]],
    ["dumpvdl2 --output decoded:text:udp:address=127.0.0.1,port=5555", []],
    ["dumphfdl --output decoded:json:file:path=gen/hfdl.json", ["/repo/gen/hfdl.json"]],
    ["satdump pipeline metop_ahrpt baseband gen/baseband.cs16 gen/output --samplerate 6000000", ["/repo/gen/output"]],
    ["satdump live metop_ahrpt gen/output", ["/repo/gen/output"]],
    ["satdump legacy live metop_ahrpt gen/output", ["/repo/gen/output"]],
    ["satdump legacy record gen/baseband", ["/repo/gen/baseband"]],
    ["satdump record gen/baseband", ["/repo/gen/baseband"]],
    ["satdump --help", []],
    ["satdump ui", []],
    ["goesproc -c gen/goes.conf --out gen/products", ["/repo/gen/products"]],
    ["goesproc -c gen/goes.conf", []],
    ["meteor_demod -o gen/meteor.wav gen/input.s", ["/repo/gen/meteor.wav"]],
    ["noaa-apt -o gen/noaa.png gen/input.wav", ["/repo/gen/noaa.png"]],
    ["wxtoimg gen/input.wav gen/output.png", ["/repo/gen/output.png"]],
    ["aptdec -o gen/apt.png gen/input.wav", ["/repo/gen/apt.png"]],
    ["gr_satellites ao-73 --file_output gen/telemetry.bin", ["/repo/gen/telemetry.bin"]],
    ["gr_satellites ao-73 --kiss_output gen/kiss.bin", ["/repo/gen/kiss.bin"]],
    ["gr_satellites ao-73 --samp_rate 48000", []],
    ["fldigi --config-dir gen/fldigi", ["/repo/gen/fldigi"]],
    ["flrig --config-dir gen/flrig", ["/repo/gen/flrig"]],
    ["flmsg --config-dir gen/flmsg", ["/repo/gen/flmsg"]],
    ["flamp --config-dir gen/flamp", ["/repo/gen/flamp"]],
    ["flarq --config-dir gen/flarq", ["/repo/gen/flarq"]],
    ["flwrap --config-dir gen/flwrap", ["/repo/gen/flwrap"]],
    ["flnet --config-dir gen/flnet", ["/repo/gen/flnet"]],
    ["fllog --config-dir gen/fllog", ["/repo/gen/fllog"]],
    ["flwkey --config-dir gen/flwkey", ["/repo/gen/flwkey"]],
    ["flcluster --config-dir gen/flcluster", ["/repo/gen/flcluster"]],
    ["flaa --config-dir gen/flaa", ["/repo/gen/flaa"]],
    ["fldigi", []],
    ["jt9 -a gen/wsjtx -t gen/tmp gen/input.wav", ["/repo/gen/wsjtx", "/repo/gen/tmp"]],
    ["wsprd -a gen/wspr -f gen/input.wav", ["/repo/gen/wspr"]],
    ["freedv 1600 gen/input.wav gen/output.wav", ["/repo/gen/output.wav"]],
    ["c2enc 1300 gen/input.raw gen/output.c2", ["/repo/gen/output.c2"]],
    ["c2dec 1300 gen/input.c2 gen/output.raw", ["/repo/gen/output.raw"]],
    ["freedv_rx 1600 gen/input.wav gen/output.wav", ["/repo/gen/output.wav"]],
    ["freedv_tx 1600 gen/input.wav gen/output.wav", ["/repo/gen/output.wav"]],
    ["direwolf -c gen/direwolf.conf -l gen/logs", ["/repo/gen/logs"]],
    ["direwolf -c gen/direwolf.conf", []],
    ["aprx -c gen/aprx.conf", ["/repo"]],
    ["aprx -l gen/aprx.log", ["/repo/gen/aprx.log"]],
    ["xastir -c gen/xastir", ["/repo/gen/xastir"]],
    ["trunk-recorder -c gen/config.json", ["/repo/recordings"]],
    ["trunk-recorder --log-dir gen/logs", ["/repo/gen/logs"]],
    ["trunk-recorder --capture-dir gen/recordings", ["/repo/gen/recordings"]],
    ["rtl_airband -c gen/airband.conf", ["/repo"]],
    ["rtl_airband -l gen/airband.log", ["/repo/gen/airband.log"]],
    ["dsd -i gen/input.wav -o gen/output.wav", ["/repo/gen/output.wav"]],
    ["dsd-fme -i gen/input.wav -w gen/output.wav -J gen/events.json", ["/repo/gen/output.wav", "/repo/gen/events.json"]],
    ["rigmem -m 1035 -r /dev/ttyUSB0 -o gen/memories.csv", ["/repo/gen/memories.csv"]],
    ["rigctl -m 1035 --save-conf=gen/rig.conf", ["/repo/gen/rig.conf"]],
    ["rotctl --save-conf gen/rot.conf", ["/repo/gen/rot.conf"]],
    ["rigctld --log-file gen/rigctld.log", ["/repo/gen/rigctld.log"]],
    ["rotctld --log-file gen/rotctld.log", ["/repo/gen/rotctld.log"]],
    ["rigctl -m 1035 get_freq", []],
    ["gpredict -i gen/gpredict", ["/repo/gen/gpredict"]],
    ["hamclock -d gen/hamclock -w 800 -h 480", ["/repo/gen/hamclock"]],
    ["srsue gen/ue.conf --log.filename=gen/ue.log --pcap.filename=gen/ue.pcap", ["/repo/gen/ue.log", "/repo/gen/ue.pcap"]],
    ["srsenb --log.filename gen/enb.log", ["/repo/gen/enb.log"]],
    ["srsepc --hss.db_file gen/hss.db", ["/repo/gen/hss.db"]],
    ["srsue gen/ue.conf", []],
    ["osmo-trx -c gen/osmo.conf -l gen/osmo.log", ["/repo/gen/osmo.log"]],
    ["osmo-bts-trx -l gen/bts.log", ["/repo/gen/bts.log"]],
    ["modes_rx -o gen/modes.bin", ["/repo/gen/modes.bin"]],
    ["rx_samples_to_file --file gen/samples.dat --rate 1000000", ["/repo/gen/samples.dat"]],
    ["txrx_loopback_to_file --file gen/loopback.dat", ["/repo/gen/loopback.dat"]],
    ["uhd_images_downloader --install-location gen/uhd-images", ["/repo/gen/uhd-images"]],
    ["uhd_images_downloader", []],
    ["uhd_images_downloader --version 4.0", []],
    ["iio_genxml -o gen/context.xml", ["/repo/gen/context.xml"]],
    ["chirp gen/radio.img", ["/repo/gen/radio.img"]],
    ["chirp --log gen/chirp.log", ["/repo/gen/chirp.log"]],
    ["chirpw gen/radio.img", ["/repo/gen/radio.img"]],
    ["chirp --download --radio Baofeng_UV-5R --serial /dev/ttyUSB0 gen/radio.img", ["/repo/gen/radio.img"]],
    ["qdmr --read-codeplug gen/codeplug.yaml", ["/repo/gen/codeplug.yaml"]],
    ["qdmr --write-codeplug gen/codeplug.yaml", []],
    ["dmrconfig -r gen/codeplug.bin", ["/repo/gen/codeplug.bin"]],
    ["dmrconfig -w gen/codeplug.bin", []],
    ["aprsd -l gen/aprsd.log", ["/repo/gen/aprsd.log"]],
    ["ardopcf -l gen/logs", ["/repo/gen/logs"]],
    ["piardopc -l gen/logs", ["/repo/gen/logs"]],
    ["mmdvmhost gen/mmdvm.ini", ["/repo"]],
    ["mmdvmhost --logfile gen/mmdvm.log", ["/repo/gen/mmdvm.log"]],
    ["ircddbgateway gen/gateway.ini", ["/repo"]],
    ["dstarrepeater gen/repeater.ini", ["/repo"]],
    ["ysfgateway gen/gateway.ini", ["/repo"]],
    ["p25gateway gen/gateway.ini", ["/repo"]],
    ["nxdngateway gen/gateway.ini", ["/repo"]],
    ["xlxd gen/xlxd.conf", ["/repo"]],
    ["urfd gen/urfd.ini", ["/repo"]],
    ["svxlink --logfile gen/svxlink.log --pidfile gen/svxlink.pid", ["/repo/gen/svxlink.log", "/repo/gen/svxlink.pid"]],
    ["remotetrx --logfile gen/remotetrx.log", ["/repo/gen/remotetrx.log"]],
    ["qtel --logfile gen/qtel.log", ["/repo/gen/qtel.log"]],
    ["svxreflector --logfile gen/reflector.log", ["/repo/gen/reflector.log"]],
    ["meshtastic --export-config gen/mesh.yaml", ["/repo/gen/mesh.yaml"]],
    ["meshtastic --info", []],
    ["meshtastic --sendtext hello", []],
    ["rnsd --config gen/reticulum", ["/repo/gen/reticulum"]],
    ["nomadnet --config gen/nomadnet", ["/repo/gen/nomadnet"]],
    ["voacapl gen/input.dat gen/output.out", ["/repo/gen/output.out"]],
    ["voacapl -o gen/output.out gen/input.dat", ["/repo/gen/output.out"]],
    ["sudo rtl_sdr -f 433920000 gen/capture.iq", ["/repo/gen/capture.iq"]],
    ["timeout 60 hackrf_transfer -r gen/capture.iq", ["/repo/gen/capture.iq"]],
    ["pnpm exec grcc -o gen/out gen/flow.grc", ["/repo/gen/out"]],
    ["uvx meshtastic --export-config gen/mesh.yaml", ["/repo/gen/mesh.yaml"]],
    ["uv run gr_satellites ao-73 --file_output gen/telemetry.bin", ["/repo/gen/telemetry.bin"]],
    ["python3 -m meshtastic --export-config gen/mesh.yaml", ["/repo/gen/mesh.yaml"]],
    ["python3 -m satdump pipeline metop_ahrpt baseband gen/baseband.cs16 gen/output", ["/repo/gen/output"]],
    ["cd gen && rtl_sdr -f 433920000 capture.iq", ["/repo/gen/capture.iq"]],
    ["rtl_sdr -f 433920000 gen/a.iq && hackrf_transfer -r gen/b.iq", ["/repo/gen/a.iq", "/repo/gen/b.iq"]],
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["echo x | tee gen/f", ["/repo/gen/f"]],
    ["sed -i s/a/b/ gen/f", ["/repo/s/a/b", "/repo/gen/f"]],
    ["constructor gen/f", []],
    ["toString gen/f", []],
    ["hasOwnProperty gen/f", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
