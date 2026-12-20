//! Readings of the whole machine beside the hardware sensors, which are the frequency of the CPU,
//! the load average, the memory kept as cache, the swap, the memory pressure, and the fans and
//! voltages of the mainboard.

use super::{
    round,
    sensors::{children, name_of, number, sensor, Group, Metric, Raw},
};
use std::{fs, path::Path};

/// `hwmon` drivers of graphics cards, whose fans and clocks belong to the GPU section.
const GRAPHICS_DRIVERS: [&str; 5] = ["amdgpu", "radeon", "nouveau", "i915", "xe"];
const KIBIBYTES_PER_GIGABYTE: f64 = 1024.0 * 1024.0;

pub fn read(raw: &mut Raw) {
    if let Some((average, highest)) = cpu_frequencies(Path::new("/sys/devices/system/cpu/cpufreq"))
    {
        raw.add(frequency("cpu-freq", "frequency", average));
        if let Some(highest) = highest {
            raw.add(frequency("cpu-freq-max", "max frequency", highest));
        }
    }
    if let Ok(text) = fs::read_to_string("/proc/loadavg") {
        for (minutes, value) in [1, 5, 15].into_iter().zip(load_averages(&text)) {
            raw.add(sensor(
                format!("cpu-load-{minutes}"),
                Group::Cpu,
                "CPU",
                &format!("{minutes} min"),
                Metric::Load,
                value,
            ));
        }
    }
    if let Ok(text) = fs::read_to_string("/proc/meminfo") {
        for found in memory_sensors(&text) {
            raw.add(found);
        }
    }
    if let Some(stalled) = fs::read_to_string("/proc/pressure/memory")
        .ok()
        .and_then(|text| pressure(&text))
    {
        raw.add(sensor(
            "ram-pressure".into(),
            Group::Ram,
            "RAM",
            "pressure",
            Metric::Usage,
            stalled,
        ));
    }
    for directory in children(Path::new("/sys/class/hwmon")) {
        for found in board_sensors(&directory) {
            raw.add(found);
        }
    }
}

fn frequency(id: &str, label: &str, megahertz: f64) -> super::sensors::Sensor {
    sensor(
        id.into(),
        Group::Cpu,
        "CPU",
        label,
        Metric::Frequency,
        megahertz,
    )
}

/// Average current frequency of the CPU policies in megahertz, and the highest one they reach.
pub fn cpu_frequencies(root: &Path) -> Option<(f64, Option<f64>)> {
    let policies: Vec<_> = children(root)
        .into_iter()
        .filter(|path| name_of(path).starts_with("policy"))
        .collect();
    let current: Vec<u64> = policies
        .iter()
        .filter_map(|policy| number(&policy.join("scaling_cur_freq")))
        .collect();
    if current.is_empty() {
        return None;
    }
    let average = current.iter().sum::<u64>() as f64 / current.len() as f64 / 1000.0;
    let highest = policies
        .iter()
        .filter_map(|policy| number(&policy.join("cpuinfo_max_freq")))
        .max()
        .map(|kilohertz| round(kilohertz as f64 / 1000.0));
    Some((round(average), highest))
}

/// The load averages over 1, 5 and 15 minutes of `/proc/loadavg`.
pub fn load_averages(text: &str) -> Vec<f64> {
    text.split_whitespace()
        .take(3)
        .map_while(|value| value.parse::<f64>().ok())
        .map(|value| (value * 100.0).round() / 100.0)
        .collect()
}

/// The memory kept as cache in gigabytes, and the share of the swap in use when there is a swap.
pub fn memory_sensors(meminfo: &str) -> Vec<super::sensors::Sensor> {
    let field = |name: &str| -> Option<f64> {
        meminfo.lines().find_map(|line| {
            line.strip_prefix(name)?
                .split_whitespace()
                .next()?
                .parse()
                .ok()
        })
    };
    let mut found = Vec::new();
    if let (Some(cached), Some(buffers)) = (field("Cached:"), field("Buffers:")) {
        found.push(sensor(
            "ram-cache".into(),
            Group::Ram,
            "RAM",
            "cache",
            Metric::Memory,
            round((cached + buffers) / KIBIBYTES_PER_GIGABYTE),
        ));
    }
    if let (Some(total), Some(free)) = (field("SwapTotal:"), field("SwapFree:")) {
        if total > 0.0 {
            found.push(sensor(
                "ram-swap".into(),
                Group::Ram,
                "RAM",
                "swap",
                Metric::Usage,
                round((total - free).max(0.0) * 100.0 / total),
            ));
        }
    }
    found
}

/// The share of the last ten seconds in which some task waited for memory, from the `some` line
/// of `/proc/pressure/memory`.
pub fn pressure(text: &str) -> Option<f64> {
    text.lines()
        .find(|line| line.starts_with("some "))?
        .split_whitespace()
        .find_map(|field| field.strip_prefix("avg10="))?
        .parse()
        .ok()
}

/// The `<prefix><index>_input` values of a `hwmon` directory with their labels, the inputs reading
/// zero left out, as a fan header with nothing plugged in does.
pub fn inputs(directory: &Path, prefix: &str) -> Vec<(String, String, u64)> {
    children(directory)
        .iter()
        .filter_map(|path| {
            let index = name_of(path)
                .strip_prefix(prefix)?
                .strip_suffix("_input")?
                .to_owned();
            if index.is_empty() || !index.chars().all(|c| c.is_ascii_digit()) {
                return None;
            }
            let value = number(path).filter(|value| *value > 0)?;
            let label = super::read_trimmed(&directory.join(format!("{prefix}{index}_label")))
                .unwrap_or_else(|| format!("{prefix}{index}"));
            Some((index, label, value))
        })
        .collect()
}

/// Fans of a mainboard or laptop chip, and its voltages when the driver names them. A chip
/// without fans is not a mainboard chip, so its voltages are left out.
pub fn board_sensors(directory: &Path) -> Vec<super::sensors::Sensor> {
    let Some(name) = super::read_trimmed(&directory.join("name")) else {
        return Vec::new();
    };
    if GRAPHICS_DRIVERS.contains(&name.as_str()) {
        return Vec::new();
    }
    let id = format!("board-{name}-{}", name_of(directory));
    let fans = inputs(directory, "fan");
    if fans.is_empty() {
        return Vec::new();
    }
    let mut found: Vec<_> = fans
        .into_iter()
        .map(|(index, label, speed)| {
            sensor(
                format!("{id}-fan-{index}"),
                Group::Board,
                &name,
                &label,
                Metric::Fan,
                speed as f64,
            )
        })
        .collect();
    found.extend(
        inputs(directory, "in")
            .into_iter()
            .filter(|(index, label, _)| *label != format!("in{index}"))
            .map(|(index, label, millivolts)| {
                sensor(
                    format!("{id}-in-{index}"),
                    Group::Board,
                    &name,
                    &label,
                    Metric::Voltage,
                    (millivolts as f64 / 10.0).round() / 100.0,
                )
            }),
    );
    found
}

#[cfg(test)]
#[path = "../../tests/unit/axum/telemetry/system.rs"]
mod tests;
