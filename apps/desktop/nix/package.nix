{
  lib,
  appimageTools,
  bubblewrap,
  coreutils,
  desktop-file-utils,
  fetchurl,
  nix,
  util-linux,
  writeShellApplication,
  writeShellScript,
}:

let
  storeView = "/.centfox-store";
  sandbox = writeShellApplication {
    name = "centfox-sandbox-store";
    runtimeInputs = [
      bubblewrap
      coreutils
      nix
      util-linux
    ];
    text = builtins.readFile ./sandbox.sh;
  };
in
appimageTools.wrapType2 (finalAttrs: {
  pname = "centfox";
  version = "0.1.0";

  src = fetchurl {
    url = "https://dl.aicentos.com/app/Centfox-${finalAttrs.version}.AppImage";
    hash = "sha512-0s49c94yI1gjTFmzCLF2BirYVDrm090gpfaPo6mEz2yS0MjtHGogP9J5NEWMqzcBRVrAPXgznyes4MF/h9pXfA==";
  };

  # AppRun uses unshare to detect whether the Chromium sandbox can run.
  extraPkgs = pkgs: [ pkgs.util-linux ];
  extraBwrapArgs = [
    "--dir"
    storeView
  ];
  extraPreBwrapCmds =
    let
      bwrap = writeShellScript "centfox-bwrap" ''
        exec ${util-linux}/bin/unshare --map-current-user --mount --keep-caps \
          ${lib.getExe sandbox} ${finalAttrs.finalPackage.fhsenv} ${storeView} "$@"
      '';
    in
    ''
      # Nix manages updates for this installation.
      unset APPIMAGE
      export CENTFOX_LINUX_BWRAP_PATH="''${CENTFOX_LINUX_BWRAP_PATH-${bwrap}}"
    '';

  nativeBuildInputs = [ desktop-file-utils ];

  extraInstallCommands = ''
    cp ${finalAttrs.contents}/*.desktop centfox.desktop
    desktop-file-install --dir="$out/share/applications" \
      --set-key=Exec --set-value="$out/bin/centfox %U" \
      --set-key=StartupWMClass --set-value=centfox \
      --remove-key=X-AppImage-Version centfox.desktop
    cp -r ${finalAttrs.contents}/usr/share/icons "$out/share/"
    install -Dm444 -t "$out/share/mime/packages" ${finalAttrs.contents}/usr/share/mime/packages/Centfox.xml
  '';

  meta = {
    description = "Centfox AI agent desktop application";
    homepage = "https://centfox.aicentos.com";
    platforms = [ "x86_64-linux" ];
    license = lib.licenses.asl20;
  };
})
