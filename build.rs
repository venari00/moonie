//! Embeds the contents of `ui/dist` in the executable.
use std::{env, fmt::Write, fs, path::Path, process::Command};

fn main() {
    let dist = Path::new("ui/dist");
    println!("cargo:rerun-if-changed=ui/dist");
    let mut table = String::from("&[\n");
    let mut names: Vec<_> = fs::read_dir(dist)
        .expect("Run `npm run build` in ui first")
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect();
    names.sort();
    for name in names {
        let mime = match name.rsplit('.').next().unwrap() {
            "html" => "text/html; charset=utf-8",
            "js" => "text/javascript; charset=utf-8",
            "css" => "text/css; charset=utf-8",
            "png" => "image/png",
            "svg" => "image/svg+xml",
            "woff2" => "font/woff2",
            _ => panic!("Unexpected page file: {name}"),
        };
        let path = fs::canonicalize(dist.join(&name)).unwrap();
        writeln!(table, "({name:?}, {mime:?}, include_bytes!({:?})),", path.to_str().unwrap()).unwrap();
    }
    table.push(']');
    fs::write(Path::new(&env::var("OUT_DIR").unwrap()).join("assets.rs"), table).unwrap();
    resources();
}

/// Compiles the icon, manifest and version resource with the Windows SDK.
fn resources() {
    println!("cargo:rerun-if-changed=assets");
    let var = |name| env::var(name).unwrap();
    let (out, root) = (var("OUT_DIR"), var("CARGO_MANIFEST_DIR").replace('\\', "/"));
    let version = var("CARGO_PKG_VERSION");
    let numbers = format!("{},0", version.replace('.', ","));
    let script = format!(r#"#pragma code_page(65001)
1 ICON "{root}/assets/moonie.ico"
1 24 "{root}/assets/moonie.manifest"
1 VERSIONINFO
FILEVERSION {numbers}
PRODUCTVERSION {numbers}
FILETYPE 1
BEGIN
  BLOCK "StringFileInfo" BEGIN BLOCK "040904B0" BEGIN
    VALUE "FileDescription", "Moonie"
    VALUE "ProductName", "Moonie"
    VALUE "InternalName", "moonie"
    VALUE "OriginalFilename", "Moonie.exe"
    VALUE "FileVersion", "{version}"
    VALUE "ProductVersion", "{version}"
    VALUE "LegalCopyright", "MIT"
  END END
  BLOCK "VarFileInfo" BEGIN VALUE "Translation", 0x409, 1200 END
END
"#);
    fs::write(format!("{out}/moonie.rc"), script).unwrap();
    let done = Command::new("rc.exe").args(["/nologo", "/fo", "moonie.res", "moonie.rc"]).current_dir(&out).status();
    assert!(done.is_ok_and(|s| s.success()), "rc.exe of the Windows SDK is needed: build in a Developer PowerShell");
    println!("cargo:rustc-link-arg-bins={out}/moonie.res");
}
