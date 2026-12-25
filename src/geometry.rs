//! Dock and panel placement in logical pixels (DIP) on one display. The reference fixtures cover
//! the shared JavaScript layout rules;
//! `steady` and `framed` keep the native window stable during a drag.
use serde::{Deserialize, Serialize};

/// Physical pixels.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Area {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Side {
    #[default]
    Left,
    Right,
}
impl Side {
    fn other(self) -> Self {
        if self == Self::Left { Self::Right } else { Self::Left }
    }
}
/// Keep the previous panel sides until they would clip.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Sides {
    pub side: Side,
    pub drop: bool,
}
/// A neighbouring display that shares an edge of this work area.
#[derive(Clone, Copy, Debug, Default)]
pub struct Seam {
    /// The neighbour's rail width.
    pub left: Option<f64>,
    pub right: bool,
}
#[derive(Clone, Copy, Debug, Default)]
pub struct Needs {
    pub media: bool,
    /// Reserve room for a lyrics or settings card.
    pub card: bool,
    /// Reserve space for written reactions.
    pub comments: bool,
}
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Layout {
    pub gutter: f64,
    pub height: f64,
    pub width: f64,
    pub rail_width: f64,
    pub home_height: f64,
    pub carry: bool,
    pub work_width: f64,
    pub work_height: f64,
    pub side: Side,
    pub lead: f64,
    pub below: f64,
    /// Height hint for panels above the anchor when the window extends beyond the work area.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seat: Option<f64>,
    /// Frame origin relative to the anchor.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub at: Option<Point>,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Placement {
    pub bounds: Area,
    pub anchor: Point,
    pub sides: Sides,
    pub layout: Layout,
}

/// The rail reserves 32 DIP for the mark plus 7 DIP on either side.
pub const SEAT: f64 = 46.0;
const REACH: f64 = 78.0;
const CARD: f64 = 570.0;
const DROP: f64 = 322.0;
const EAR: f64 = 98.0;
const SLACK: f64 = 48.0;

/// Match JavaScript's `Math.round` at negative half-pixels.
pub fn round(value: f64) -> f64 {
    (value + 0.5).floor()
}
fn clamp(value: f64, low: f64, high: f64) -> f64 {
    low.max(high.min(value))
}
pub fn rail(area: Area) -> Area {
    let preferred = 560f64.max(680f64.min(round(area.width * 0.34)));
    let width = 1f64.max(preferred.min(area.width - 24.0));
    let height = 120.0;
    Area {
        x: area.x + area.width - width - 12.0,
        y: area.y.max(area.y + area.height - height - 12.0),
        width,
        height,
    }
}

pub fn place(area: Area, needs: Needs, carry: bool, anchor: Option<Point>, prior: Sides, seam: Seam) -> Placement {
    let rail = rail(area);
    let right = area.x + area.width;
    let floor = area.y + area.height;
    let room = if anchor.is_some() { 0f64.max(area.width - rail.width) } else { right - rail.x - rail.width };
    let gutter = 12f64.min(0f64.max(room));
    let width = rail.width + gutter;
    let base = if needs.media && needs.comments { 256.0 } else { 154.0 };
    let wanted = if needs.card { CARD } else { base };
    let Some(anchor) = anchor else {
        let x = rail.x + rail.width;
        let bottom = floor.min(rail.y + rail.height);
        let height = wanted.min(1f64.max(bottom - area.y));
        let left = x - rail.width;
        let frame = 1f64.max(right.min(left + width) - left);
        return Placement {
            bounds: Area { x: left, y: bottom - height, width: frame, height },
            anchor: Point { x, y: bottom },
            sides: Sides { side: Side::Left, drop: prior.drop },
            layout: Layout {
                gutter, height, width: frame, rail_width: frame - gutter, home_height: height, carry,
                work_width: area.width, work_height: area.height, side: Side::Left, lead: 0.0, below: 0.0, seat: None, at: None,
            },
        };
    };

    let min_x = area.x + if carry && seam.left.is_some() { 0.0 } else { SEAT + gutter };
    let max_x = right + if carry && seam.right { SEAT } else { -gutter };
    let x = round(clamp(anchor.x, min_x.min(max_x), max_x));
    let short = |side: Side| {
        let fits = if side == Side::Left { x + gutter - area.x } else { right - (x - SEAT - gutter) };
        0f64.max(width - fits)
    };
    let mut side = prior.side;
    let other = side.other();
    if short(side) > 0.0 && (short(other) == 0.0 || short(other) + SLACK < short(side)) {
        side = other;
    }
    let (left, frame, lead) = if side == Side::Left {
        let left = area.x.max(x - rail.width);
        (left, x + gutter - left, 0.0)
    } else {
        let lead = match seam.left {
            Some(neighbour) => neighbour - SEAT,
            None => 0f64.max((gutter + REACH).min(x - SEAT - area.x)),
        };
        let left = x - SEAT - lead;
        (left, (lead + rail.width).min(right - left), lead)
    };
    let rail_width = frame - if side == Side::Left { gutter } else { lead };

    let y = round(clamp(anchor.y, floor.min(area.y + EAR), floor));
    let above = y - area.y;
    let under = floor - y;
    let top = wanted.min(above);
    let raised = rail_width + gutter <= 455.0;
    let edge = above.min(if raised { 136.0 } else { 107.0 });
    let mut drop = prior.drop;
    let (mut below, mut home_height) = (0.0, top);
    if needs.card {
        let needed = DROP + 107.0 - edge;
        let lack = |down: bool| 0f64.max(if down { needed - under } else { CARD - above });
        if lack(drop) > 0.0 && (lack(!drop) == 0.0 || lack(!drop) + SLACK < lack(drop)) {
            drop = !drop;
        }
        if under == 0.0 {
            drop = false;
        }
        if drop {
            below = needed.min(under);
            home_height = below + edge - 19.0 + if raised { 136.0 } else { 34.0 };
        }
    }
    let height = top + below;
    Placement {
        bounds: Area { x: left, y: y - top, width: frame, height },
        anchor: Point { x, y },
        sides: Sides { side, drop },
        layout: Layout {
            gutter, height, width: frame, rail_width, home_height, carry,
            work_width: area.width, work_height: area.height, side, lead, below, seat: None, at: None,
        },
    }
}

/// Let the transparent frame extend beyond the screen. Clipping it at each drag step would resize
/// the page.
pub fn steady(mut found: Placement, area: Area, needs: Needs, seam: Seam) -> Placement {
    let carry = found.layout.carry;
    let rail = rail(area).width;
    let (b, l) = (&mut found.bounds, &mut found.layout);
    let above = found.anchor.y - area.y;
    let wanted = if needs.card { CARD } else if needs.media && needs.comments { 256.0 } else { 154.0 };
    let more = 0f64.max(wanted - (l.height - l.below));
    b.y -= more;
    b.height += more;
    l.height += more;
    // Below 136 DIP the page needs the exact height; otherwise it only distinguishes heights
    // below 256 DIP.
    l.seat = Some(if above >= 256.0 { wanted } else if above >= 136.0 { 200.0 } else { above });
    if l.below > 0.0 {
        let raised = l.rail_width + l.gutter <= 455.0;
        let edge = above.min(if raised { 136.0 } else { 107.0 });
        let whole = DROP + 107.0 - EAR;
        if carry || l.below >= DROP + 107.0 - edge {
            b.height += whole - l.below;
            l.height += whole - l.below;
            l.below = whole;
        }
        if carry {
            l.home_height = DROP + 107.0 - 19.0 + if raised { 136.0 } else { 34.0 };
        }
    } else if carry {
        l.home_height = wanted;
    }
    let mut widen = |left: f64, right: f64| {
        b.x -= left;
        b.width += left + right;
        l.width += left + right;
    };
    if l.side == Side::Right {
        if seam.left.is_none() {
            let more = l.gutter + REACH - l.lead;
            widen(more, 0.0);
            l.lead += more;
        }
        if carry {
            widen(0.0, rail - l.rail_width);
            l.rail_width = rail;
        }
    } else if carry {
        widen(rail - l.rail_width, 0.0);
        l.rail_width = rail;
    }
    found
}

/// Frame extents from the anchor: left, up, right, down. These land on whole pixels at common
/// display scales. Keep them in sync with `ui/host/host.css`.
const WINDOW: [f64; 4] = [684.0, 572.0, 644.0, 332.0];
/// Move panels inside a fixed window so they do not jump between a native move and a page
/// repaint.
/// `zoom` is the highest monitor scale divided by the current scale; this keeps the physical
/// window size constant.
pub fn framed(mut found: Placement, zoom: f64) -> Placement {
    let [left, up, right, down] = WINDOW.map(|v| v * zoom);
    // Ignore fractional work-area noise when comparing layouts.
    let tidy = |v: f64| round(v * 1000.0) / 1000.0;
    found.layout.at = Some(Point { x: tidy(found.bounds.x - found.anchor.x), y: tidy(found.bounds.y - found.anchor.y) });
    found.bounds = Area { x: found.anchor.x - left, y: found.anchor.y - up, width: left + right, height: up + down };
    found
}

/// Preserve distance from the nearer edge when the work area changes size, as in
/// `placementStore.js`.
fn axis(value: f64, from: f64, from_size: f64, to: f64, to_size: f64, lead: f64, lead_to: f64) -> f64 {
    if from_size == to_size {
        return to + (value - from);
    }
    let near = value - lead - from;
    let far = from + from_size - value;
    if far <= near { to + to_size - far } else { to + near + lead_to }
}
pub fn remap(spot: Point, side: Side, from: Area, to: Area) -> Point {
    let lead = |area| if side == Side::Right { SEAT + 12.0 } else { rail(area).width };
    Point {
        x: axis(spot.x, from.x, from.width, to.x, to.width, lead(from), lead(to)),
        y: axis(spot.y, from.y, from.height, to.y, to.height, 0.0, 0.0),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    fn close(a: f64, b: &Value) -> bool {
        (a - b.as_f64().unwrap()).abs() < 1e-6
    }
    /// `tests/placement.json` records reference layouts for 1,500 random combinations of
    /// displays, positions, seams and settings.
    #[test]
    fn matches_reference() {
        let cases: Vec<Value> = serde_json::from_str(include_str!("../tests/placement.json")).unwrap();
        assert!(cases.len() >= 1500);
        for case in &cases {
            let area: Area = serde_json::from_value(case["area"].clone()).unwrap();
            let flag = |name: &str| case[name] == true;
            let prior = Sides { side: if case["prior"]["side"] == "right" { Side::Right } else { Side::Left }, drop: case["prior"]["drop"] == true };
            let anchor = serde_json::from_value::<Option<Point>>(case["anchor"].clone()).unwrap();
            let seam = Seam { left: case["seam"]["left"].as_f64().filter(|v| *v > 0.0), right: case["seam"]["right"] == true };
            let needs = Needs { media: flag("media"), card: flag("media") && flag("lyrics"), comments: flag("comments") };
            let got = place(area, needs, flag("carry"), anchor, prior, seam);
            let want = &case["out"];
            for (value, key) in [(got.bounds.x, "x"), (got.bounds.y, "y"), (got.bounds.width, "width"), (got.bounds.height, "height")] {
                assert!(close(value, &want["bounds"][key]), "{key}: {got:?}\n{case}");
            }
            assert!(close(got.anchor.x, &want["anchor"]["x"]) && close(got.anchor.y, &want["anchor"]["y"]), "{got:?}\n{case}");
            assert_eq!(got.sides.drop, want["drop"] == true, "{case}");
            let layout = serde_json::to_value(got.layout).unwrap();
            for (key, value) in want["layout"].as_object().unwrap() {
                match value.as_f64() {
                    Some(number) => assert!(close(layout[key].as_f64().unwrap(), &Value::from(number)), "{key}: {layout}\n{case}"),
                    None => assert_eq!(&layout[key], value, "{key}\n{case}"),
                }
            }
        }
    }
    #[test]
    fn a_drag_never_resizes() {
        let area = Area { x: 0.0, y: 0.0, width: 1707.0, height: 1019.0 };
        let needs = Needs { media: true, card: true, comments: false };
        let mut sizes = std::collections::HashSet::new();
        let mut sides = Sides { side: Side::Right, drop: true };
        for step in 0..=1000 {
            let at = Point { x: 60.0 + f64::from(step), y: 98.0 + f64::from(step) * 0.8 };
            let plain = place(area, needs, true, Some(at), sides, Seam::default());
            sides = plain.sides;
            let found = steady(plain, area, needs, Seam::default());
            let (b, l) = (found.bounds, found.layout);
            // The frame changes at the screen edge; the anchor must not move inside it.
            let x = if l.side == Side::Right { b.x + l.lead + SEAT } else { b.x + b.width - l.gutter };
            assert!((x - found.anchor.x).abs() < 1e-6 && (b.y + b.height - l.below - found.anchor.y).abs() < 1e-6, "{found:?}");
            sizes.insert((b.width as i32, b.height as i32));
            for zoom in [1.0, 1.5] {
                let window = framed(found, zoom);
                let at = window.layout.at.unwrap();
                let (x, y) = (at.x + WINDOW[0] * zoom, at.y + WINDOW[1] * zoom);
                assert!(x >= 0.0 && y >= 0.0 && x + l.width <= window.bounds.width && y + l.height <= window.bounds.height, "{found:?}");
                let line = at.x + if l.side == Side::Right { l.lead + SEAT } else { l.width - l.gutter };
                assert!(line.abs() < 0.01 && (at.y + l.height - l.below).abs() < 0.01, "she never moves in her window");
            }
        }
        assert!(sizes.len() <= 4, "one for each side of her: {sizes:?}");
    }
    #[test]
    fn remaps_like_reference() {
        let cases: Vec<Value> = serde_json::from_str(include_str!("../tests/remap.json")).unwrap();
        for case in &cases {
            let read = |key: &str| serde_json::from_value::<Area>(case[key].clone()).unwrap();
            let spot = serde_json::from_value(case["spot"].clone()).unwrap();
            let side = if case["side"] == "right" { Side::Right } else { Side::Left };
            let got = remap(spot, side, read("from"), read("to"));
            assert!(close(got.x, &case["out"]["x"]) && close(got.y, &case["out"]["y"]), "{got:?}\n{case}");
        }
    }
}
