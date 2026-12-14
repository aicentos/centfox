{
  esbuild,
  gitMinimal,
  glib,
  hello,
  nodejs,
  runCommand,
  testers,
  centfox,
  writeShellScriptBin,
  writeText,
  zip,
}:

let
  dependencies = builtins.genList (i: builtins.toFile "centfox-test-data-${toString i}" "data") 3000;
  manifest = builtins.toFile "centfox-test-manifest" (
    builtins.concatStringsSep "\n" dependencies + "\n"
  );
  manifestLink = runCommand "centfox-test-manifest-link" { } ''ln -s ${manifest} "$out"'';
  largeTool = writeShellScriptBin "check-tool-data" ''
    manifest=$(readlink ${manifestLink}) || exit 1
    while IFS= read -r file; do
      [[ -r $file ]] || exit 1
    done < "$manifest"
  '';
  linkedTool = runCommand "centfox-test-linked-tool" { } ''
    mkdir -p "$out/bin"
    ln -s ${largeTool}/bin/check-tool-data "$out/bin/check-tool-data"
  '';

  # Electron's Node mode has no app object for the desktop capability probe.
  electron = writeText "electron.mjs" "export const app = { isPackaged: true };";
  runner = runCommand "centfox-sandbox-test.mjs" { nativeBuildInputs = [ esbuild ]; } ''
    cd ${../src/main/sandbox}
    esbuild --bundle --platform=node --format=esm --alias:electron=${electron} \
      --alias:@centfox/runtime-node=${../../../packages/runtime-node/src} \
      --alias:@centfox/action-rpc=${../../../packages/action-rpc/src/endpoint-file.ts} \
      --outfile="$out" <<'JS'
    import { assertSandboxAvailableForMode } from "./capability.ts";
    import { createLinuxBubblewrapCommandOperations, runWithSandboxShellGrant } from "@centfox/runtime-node/sandbox";

    await assertSandboxAvailableForMode("sandbox", async () => "sandbox");
    const shell = createLinuxBubblewrapCommandOperations({
      resolveShell: () => ({ executable: "/bin/bash", args: ["-c"] }),
    });
    const [command, path, ...allowWriteRoots] = process.argv.slice(2);
    const cwd = process.cwd();
    const { exitCode } = await runWithSandboxShellGrant(cwd, { allowReadRoots: [], allowWriteRoots }, () =>
      shell.exec(command, cwd, {
        env: { ...process.env, PATH: path || process.env.PATH },
        onData: chunk => process.stdout.write(chunk),
        timeout: 15,
      })
    );
    process.exitCode = exitCode ?? 1;
    JS
  '';
in
testers.runNixOSTest {
  name = "centfox-agent-sandbox";
  nodes.machine = {
    nix.settings.experimental-features = [ "nix-command" ];
    users.users.alice = {
      isNormalUser = true;
      packages = [ hello ];
    };
    networking.hosts."127.0.0.1" = [ "centfox-sandbox.test" ];
    time.timeZone = "Asia/Singapore";
    environment.etc."centfox-test-host-only".text = "host fixture";
    virtualisation.additionalPaths = [
      linkedTool
      nodejs
    ];
    environment.systemPackages = [
      gitMinimal
      glib.bin
      centfox
      zip
    ];
  };

  testScript = ''
    import shlex

    def as_user(command):
        return "su - alice -c " + shlex.quote(command)

    def sandbox(command, *write_roots, path=""):
        args = shlex.join(["centfox", "${runner}", command, path, *write_roots])
        return as_user(f"cd workspace && ELECTRON_RUN_AS_NODE=1 {args}")

    machine.wait_for_unit("multi-user.target")
    desktop_entry = "desktop-profile/share/applications/centfox.desktop"
    machine.succeed(as_user(
        "nix profile add --offline --profile desktop-profile ${centfox} "
        "&& test -x desktop-profile/bin/centfox "
        f"&& grep -Fx 'StartupWMClass=centfox' {desktop_entry} "
        f"&& grep -Fx 'Icon=Centfox' {desktop_entry} "
        "&& test -r desktop-profile/share/icons/hicolor/256x256/apps/Centfox.png"
    ))
    machine.succeed(as_user(
        "touch package.json && zip -q plugin.centfoxpkg package.json "
        "&& gio info -a standard::content-type plugin.centfoxpkg | grep -F 'application/vnd.centfox.plugin+zip' "
        "&& gio mime application/vnd.centfox.plugin+zip | grep -F 'centfox.desktop' "
        "&& gio mime x-scheme-handler/centfox | grep -F 'centfox.desktop'"
    ))
    machine.succeed(as_user(
        "mkdir workspace sibling && echo original > sibling/marker "
        "&& nix profile add --offline ${nodejs}"
    ))
    machine.succeed(sandbox("git init -q && echo hello > greeting && git add greeting"))
    assert machine.succeed(as_user("git -C workspace show :greeting")).strip() == "hello"
    profile_tools = "command -v hello npm && hello --version && npm --version"
    assert machine.succeed(sandbox(profile_tools)).strip() == machine.succeed(as_user(profile_tools)).strip()

    machine.succeed(as_user(
        "mkdir 'tool links' "
        "&& ln -s ${linkedTool}/bin/check-tool-data 'tool links/check-tool-data'"
    ))
    machine.succeed(sandbox(
        "check-tool-data && test -r ${centfox}/share/applications/centfox.desktop "
        "&& test ! -e ${centfox}/bin/centfox && test ! -w /nix/store "
        "&& test ! -e /etc/profiles/per-user/alice/bin/hello",
        "${centfox}/share/applications",
        path="/home/alice/tool links:/usr/bin",
    ))
    machine.succeed(sandbox(
        "getent hosts centfox-sandbox.test && test -r /etc/resolv.conf "
        "&& test ! -e /.host-etc/centfox-test-host-only"
    ))
    user_context = "id -un && grep -E '^Cap(Eff|Amb):' /proc/self/status"
    assert machine.succeed(sandbox(user_context)).strip() == machine.succeed(as_user(user_context)).strip()
    system_files = "sha256sum /etc/os-release /etc/localtime /etc/ssl/certs/ca-certificates.crt"
    assert machine.succeed(sandbox(system_files)).strip() == machine.succeed(system_files).strip()

    # The runner is a store path outside the installed tools' closures.
    machine.succeed(sandbox("test ! -e ${runner} && test ! -e ../sibling/marker"))
    write_sibling = "echo changed > ../sibling/marker"
    machine.fail(sandbox(write_sibling))
    machine.succeed(as_user("grep -Fx original sibling/marker"))
    machine.succeed(sandbox(write_sibling, "/home/alice/sibling"))
    machine.succeed(as_user("grep -Fx changed sibling/marker"))
  '';
}
