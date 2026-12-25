pub(super) const RATE: u32 = 24_000;
pub(super) const SAMPLES: usize = RATE as usize / 50;
pub(super) type Frame = [i16; SAMPLES];

/// Average across the real source interval of each output sample. Integer
/// phase carries across callbacks, including 44.1 kHz and split buffers.
pub(super) struct Converter {
    source: u32,
    dest: u32,
    remaining: u32,
    total: f32,
}
impl Converter {
    pub fn new(source: u32, dest: u32) -> Self {
        Self {
            source,
            dest,
            remaining: source,
            total: 0.0,
        }
    }
    pub fn push(&mut self, value: f32, mut emit: impl FnMut(f32)) {
        let mut left = self.dest;
        while left > 0 {
            let count = self.remaining.min(left);
            self.total += value * count as f32;
            left -= count;
            self.remaining -= count;
            if self.remaining == 0 {
                emit(self.total / self.source as f32);
                self.total = 0.0;
                self.remaining = self.source;
            }
        }
    }
}

#[test]
fn preserves_clock_and_dc_across_callback_boundaries() {
    for rate in [8_000, 16_000, 44_100, 48_000, 96_000] {
        let mut resample = Converter::new(rate, RATE);
        let mut count = 0;
        for _ in 0..rate {
            resample.push(0.25, |value| {
                assert!((value - 0.25).abs() < 0.0001);
                count += 1;
            });
        }
        assert_eq!(count, RATE);
    }
}
