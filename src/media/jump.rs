//! Show the requested seek position while the player is still reporting its old timeline.
use super::Source;

/// Maximum override time in milliseconds before the player's position wins.
const PATIENCE: f64 = 3_000.0;
/// Tolerance in seconds for matching timeline reports.
const NEAR: f64 = 1.5;

pub struct Jump {
    id: String,
    title: String,
    /// Previous positions, including targets of earlier seeks on the same track.
    left: Vec<Source>,
    to: Source,
}
impl Jump {
    pub fn new(source: &Source, to: f64, before: Option<Jump>, now: f64) -> Self {
        let place = |position: f64, sampled: f64| Source {
            position, sampled, playing: source.playing, duration: source.duration, ..Default::default()
        };
        let mut left = vec![place(source.position, source.sampled)];
        if let Some(before) = before.filter(|b| b.id == source.id && b.title == source.title) {
            left.extend(before.left);
            left.push(before.to);
        }
        Self { id: source.id.clone(), title: source.title.clone(), left, to: place(to, now) }
    }
    /// Override only stale reports from the same source and track. `None` leaves the reported
    /// position unchanged.
    pub fn at(&self, source: &Source, now: f64) -> Option<f64> {
        let (told, to) = (source.at(now), self.to.at(now));
        let same = source.id == self.id && source.title == self.title && now - self.to.sampled < PATIENCE;
        let old = || self.left.iter().any(|s| (s.at(now) - told).abs() <= NEAR);
        (same && (told - to).abs() > NEAR && old()).then_some(to)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn song(position: f64, sampled: f64) -> Source {
        Source { id: "a".into(), title: "Song".into(), playing: true, duration: 200.0, position, sampled, ..Default::default() }
    }
    #[test]
    fn the_place_it_left_is_not_shown_again() {
        let jump = Jump::new(&song(10.0, 0.0), 120.0, None, 1000.0);
        assert_eq!(jump.at(&song(10.0, 0.0), 1000.0), Some(120.0));
        assert_eq!(jump.at(&song(10.5, 500.0), 1500.0), Some(120.5), "still the old report");
        assert_eq!(jump.at(&song(120.2, 1600.0), 1700.0), None, "the player is there");
        assert_eq!(jump.at(&song(60.0, 1600.0), 1700.0), None, "it went somewhere else");
        assert_eq!(jump.at(&song(10.0, 0.0), 4100.0), None, "it did not go");
        assert_eq!(jump.at(&Source { title: "Next".into(), ..song(11.0, 1000.0) }, 1100.0), None);
    }
    #[test]
    fn a_second_jump_outlives_the_first() {
        let first = Jump::new(&song(10.0, 0.0), 120.0, None, 1000.0);
        let second = Jump::new(&song(10.0, 0.0), 60.0, Some(first), 1300.0);
        assert_eq!(second.at(&song(120.0, 1100.0), 1400.0), Some(60.1), "the report of the first");
        assert_eq!(second.at(&song(60.0, 1500.0), 1600.0), None);
    }
}
