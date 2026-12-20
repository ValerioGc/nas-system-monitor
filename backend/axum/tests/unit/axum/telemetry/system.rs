use super::*;
use std::path::PathBuf;

fn folder(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = std::env::temp_dir().join(format!("nas-monitor-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    for (path, content) in files {
        let path = root.join(path);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, content).unwrap();
    }
    root
}

#[test]
fn the_cpu_frequency_is_the_average_of_its_policies_with_the_highest_reachable() {
    let root = folder(
        "cpufreq",
        &[
            ("policy0/scaling_cur_freq", "800000\n"),
            ("policy0/cpuinfo_max_freq", "4600000\n"),
            ("policy1/scaling_cur_freq", "3400000\n"),
            ("policy1/cpuinfo_max_freq", "4900000\n"),
            ("boost", "1\n"),
        ],
    );
    assert_eq!(cpu_frequencies(&root), Some((2100.0, Some(4900.0))));
    assert_eq!(cpu_frequencies(&root.join("missing")), None);
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn the_load_averages_come_from_the_first_three_fields() {
    assert_eq!(
        load_averages("0.52 1.204 0.98 2/811 4242\n"),
        [0.52, 1.2, 0.98]
    );
    assert!(load_averages("").is_empty());
}

#[test]
fn the_cache_and_the_swap_come_from_meminfo_and_no_swap_gives_no_sensor() {
    let found = memory_sensors(
        "MemTotal: 8388608 kB\nBuffers: 524288 kB\nCached: 1572864 kB\nSwapTotal: 2097152 kB\nSwapFree: 1572864 kB\n",
    );
    let values: Vec<(&str, Metric, f64)> = found
        .iter()
        .map(|found| (found.id.as_str(), found.metric, found.value))
        .collect();
    assert_eq!(
        values,
        [
            ("ram-cache", Metric::Memory, 2.0),
            ("ram-swap", Metric::Usage, 25.0)
        ]
    );
    let without_swap =
        memory_sensors("Buffers: 0 kB\nCached: 0 kB\nSwapTotal: 0 kB\nSwapFree: 0 kB\n");
    assert_eq!(without_swap.len(), 1);
}

#[test]
fn the_memory_pressure_is_the_ten_second_average_of_the_some_line() {
    assert_eq!(
        pressure("some avg10=1.25 avg60=0.40 avg300=0.10 total=123\nfull avg10=0.50 avg60=0.00 avg300=0.00 total=9\n"),
        Some(1.25)
    );
    assert_eq!(pressure("full avg10=0.50\n"), None);
}

#[test]
fn a_mainboard_chip_gives_its_running_fans_and_its_named_voltages() {
    let chip = folder(
        "board",
        &[
            ("name", "nct6798\n"),
            ("fan1_input", "1180\n"),
            ("fan1_label", "CPU Fan\n"),
            ("fan2_input", "0\n"),
            ("fan3_input", "720\n"),
            ("in0_input", "1032\n"),
            ("in0_label", "Vcore\n"),
            ("in1_input", "1800\n"),
            ("fan1_min", "300\n"),
        ],
    );
    let found = board_sensors(&chip);
    let values: Vec<(String, &str, Metric, f64)> = found
        .iter()
        .map(|found| {
            (
                found.label.clone(),
                found.device.as_str(),
                found.metric,
                found.value,
            )
        })
        .collect();
    assert_eq!(
        values,
        [
            ("CPU Fan".to_owned(), "nct6798", Metric::Fan, 1180.0),
            ("fan3".to_owned(), "nct6798", Metric::Fan, 720.0),
            ("Vcore".to_owned(), "nct6798", Metric::Voltage, 1.03),
        ]
    );
    assert!(found.iter().all(|found| found.group == Group::Board));
    fs::remove_dir_all(chip).unwrap();
}

#[test]
fn chips_without_fans_and_graphics_cards_stay_out_of_the_mainboard() {
    let voltages = folder(
        "voltages",
        &[
            ("name", "BAT0\n"),
            ("in0_input", "12400\n"),
            ("in0_label", "battery\n"),
        ],
    );
    let card = folder("card", &[("name", "amdgpu\n"), ("fan1_input", "1500\n")]);
    let unnamed = folder("unnamed", &[("fan1_input", "900\n")]);
    assert!(board_sensors(&voltages).is_empty());
    assert!(board_sensors(&card).is_empty());
    assert!(board_sensors(&unnamed).is_empty());
    for root in [voltages, card, unnamed] {
        fs::remove_dir_all(root).unwrap();
    }
}
