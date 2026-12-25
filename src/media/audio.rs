//! Per-app volume across active Windows audio outputs.
use super::apps;
use windows::{
    Win32::{Media::Audio::*, System::Com::*},
    core::{Interface, Result},
};

fn sessions(app: &str) -> Result<Vec<(ISimpleAudioVolume, bool)>> {
    let target = apps::target(app);
    let mut found = Vec::new();
    unsafe {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let outputs = devices.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)?;
        for i in 0..outputs.GetCount()? {
            let manager: IAudioSessionManager2 = outputs.Item(i)?.Activate(CLSCTX_ALL, None)?;
            let list = manager.GetSessionEnumerator()?;
            for j in 0..list.GetCount()? {
                let Ok(control) = list.GetSession(j).and_then(|s| s.cast::<IAudioSessionControl2>()) else { continue };
                let Ok(id) = control.GetProcessId() else { continue };
                if id == 0 || !apps::process(id).is_some_and(|(path, identity)| apps::owns(app, target.as_deref(), &path, &identity)) {
                    continue;
                }
                found.push((control.cast()?, control.GetState() == Ok(AudioSessionStateActive)));
            }
        }
    }
    Ok(found)
}
pub fn read(app: &str) -> Option<(f64, bool)> {
    let mut all = sessions(app).ok()?;
    // Read an active session first if several sessions belong to the app.
    all.sort_by_key(|(_, active)| !active);
    let (volume, _) = all.first()?;
    unsafe { Some((f64::from(volume.GetMasterVolume().ok()?), volume.GetMute().ok()?.as_bool())) }
}
pub fn set(app: &str, level: Option<f64>, mute: Option<bool>) -> bool {
    let Ok(all) = sessions(app) else { return false };
    let mut done = false;
    for (volume, _) in all {
        unsafe {
            if let Some(level) = level {
                done |= volume.SetMasterVolume(level.clamp(0.0, 1.0) as f32, std::ptr::null()).is_ok();
            }
            if let Some(mute) = mute {
                done |= volume.SetMute(mute, std::ptr::null()).is_ok();
            }
        }
    }
    done
}
