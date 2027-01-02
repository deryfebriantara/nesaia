//! Mengenali swipe dua jari mendatar di sidebar untuk berpindah Space.
//!
//! Murni perhitungan: `app` menerjemahkan event gulir trackpad ke `feed`, lalu
//! menjalankan hasilnya. Satu gestur berpindah paling banyak satu Space, dan
//! gestur yang dimulai tegak tetap menggulir daftar tab seperti biasa.

/// Geser total (pt) sebelum arah gestur diputuskan.
const DECIDE: f64 = 8.0;
/// Geser mendatar (pt) yang memindahkan Space.
const TRIGGER: f64 = 60.0;
/// Gerak mendatar harus sekian kali lebih besar dari gerak tegak.
const DOMINANCE: f64 = 1.5;

/// Tahap event gulir trackpad.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SwipePhase {
    Began,
    Changed,
    /// Jari diangkat atau gestur dibatalkan.
    Ended,
    /// Gulir lanjutan (inersia) setelah jari diangkat.
    Momentum,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SwipeOutcome {
    /// Bukan swipe mendatar: teruskan event ke penggulir.
    Pass,
    /// Bagian dari swipe mendatar: jangan teruskan.
    Consume,
    /// Ambang tercapai: pindah ke Space berikutnya (`true`) atau sebelumnya.
    Switch { forward: bool },
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
enum Axis {
    /// Tidak ada gestur, atau gestur tegak.
    #[default]
    Other,
    Undecided,
    Horizontal,
    /// Mendatar dan sudah memindahkan Space.
    Fired,
}

#[derive(Debug, Default)]
pub struct SwipeTracker {
    axis: Axis,
    x: f64,
    y: f64,
}

impl SwipeTracker {
    /// `dx` dan `dy` adalah geser isi (pt) sesuai setelan arah gulir macOS;
    /// `dx` negatif berarti isi bergerak ke kiri, yaitu menuju Space berikutnya.
    pub fn feed(&mut self, phase: SwipePhase, dx: f64, dy: f64) -> SwipeOutcome {
        match phase {
            SwipePhase::Began => *self = Self { axis: Axis::Undecided, x: 0.0, y: 0.0 },
            SwipePhase::Changed => {}
            // Penggulir menerima awal gestur, jadi akhirnya juga harus sampai.
            SwipePhase::Ended => {
                if self.axis == Axis::Undecided {
                    self.axis = Axis::Other;
                }
                return SwipeOutcome::Pass;
            }
            SwipePhase::Momentum => {
                return match self.axis {
                    Axis::Horizontal | Axis::Fired => SwipeOutcome::Consume,
                    Axis::Other | Axis::Undecided => SwipeOutcome::Pass,
                };
            }
        }
        self.x += dx;
        self.y += dy;
        if self.axis == Axis::Undecided && self.x.abs() + self.y.abs() >= DECIDE {
            self.axis = if self.x.abs() > DOMINANCE * self.y.abs() { Axis::Horizontal } else { Axis::Other };
        }
        match self.axis {
            Axis::Other | Axis::Undecided => SwipeOutcome::Pass,
            Axis::Horizontal if self.x.abs() >= TRIGGER => {
                self.axis = Axis::Fired;
                SwipeOutcome::Switch { forward: self.x < 0.0 }
            }
            Axis::Horizontal | Axis::Fired => SwipeOutcome::Consume,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::SwipeOutcome::{Consume, Pass, Switch};
    use super::SwipePhase::{Began, Changed, Ended, Momentum};
    use super::*;

    /// Satu gestur: awal tanpa geser, lalu `steps` event (dx, dy).
    fn gesture(t: &mut SwipeTracker, steps: &[(f64, f64)]) -> Vec<SwipeOutcome> {
        t.feed(Began, 0.0, 0.0);
        steps.iter().map(|&(x, y)| t.feed(Changed, x, y)).collect()
    }

    #[test]
    fn swipe_left_goes_forward_and_right_goes_back() {
        let mut t = SwipeTracker::default();
        assert_eq!(gesture(&mut t, &[(-30.0, 0.0), (-30.0, 0.0)]), [Consume, Switch { forward: true }]);
        assert_eq!(gesture(&mut t, &[(30.0, 2.0), (30.0, -2.0)]), [Consume, Switch { forward: false }]);
    }

    #[test]
    fn one_gesture_switches_once_including_momentum() {
        let mut t = SwipeTracker::default();
        let out = gesture(&mut t, &[(-70.0, 0.0), (-200.0, 0.0), (300.0, 0.0)]);
        assert_eq!(out, [Switch { forward: true }, Consume, Consume]);
        assert_eq!(t.feed(Ended, 0.0, 0.0), Pass);
        assert_eq!(t.feed(Momentum, -500.0, 0.0), Consume);
        assert_eq!(gesture(&mut t, &[(-70.0, 0.0)]), [Switch { forward: true }]);
    }

    #[test]
    fn vertical_scroll_is_never_taken_over() {
        let mut t = SwipeTracker::default();
        assert_eq!(gesture(&mut t, &[(1.0, 20.0), (-200.0, 0.0)]), [Pass, Pass]);
        assert_eq!(t.feed(Ended, 0.0, 0.0), Pass);
        assert_eq!(t.feed(Momentum, 0.0, 40.0), Pass);
        // Diagonal 45 derajat dianggap menggulir.
        assert_eq!(gesture(&mut t, &[(40.0, 40.0), (40.0, 40.0)]), [Pass, Pass]);
    }

    #[test]
    fn short_swipe_does_nothing() {
        let mut t = SwipeTracker::default();
        assert_eq!(gesture(&mut t, &[(-3.0, 0.0), (-40.0, 0.0)]), [Pass, Consume]);
        assert_eq!(t.feed(Ended, 0.0, 0.0), Pass);
        // Inersianya tidak ikut dihitung.
        assert_eq!(t.feed(Momentum, -100.0, 0.0), Consume);
    }

    #[test]
    fn events_without_a_started_gesture_pass_through() {
        let mut t = SwipeTracker::default();
        assert_eq!(t.feed(Changed, -100.0, 0.0), Pass);
        assert_eq!(t.feed(Momentum, -100.0, 0.0), Pass);
    }
}
