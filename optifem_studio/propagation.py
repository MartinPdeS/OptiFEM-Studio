"""Bound the independent guided-mode calculations used by the Solver panel."""

import numpy as np
from OptiFEM.envelope import depleted_harmonic, propagate_envelope, pulse_spectrum
from ._inputs import _number


def propagation_report(*, project):
    """Convert the displayed optical units to SI and return paired samples."""
    if not isinstance(project, dict):
        raise ValueError("Supply optical propagation inputs.")
    power = _number(value=project["power"], low=1e-8, high=1e6)
    length = _number(value=project["length"], low=1e-6, high=1e5)
    tolerance = _number(value=project["tolerance"], low=1e-10, high=1e-3)
    if project["kind"] == "harmonic":
        coupling = _number(value=project["coupling"], low=0, high=1e6)
        mismatch = _number(value=project["mismatch"], low=-1e8, high=1e8)
        if length*(abs(mismatch)+coupling*np.sqrt(power)) > 100:
            raise ValueError("Reduce the length to resolve the phase and power exchange.")
        z, a, b = depleted_harmonic(pump=np.sqrt(power), length=length, mismatch=mismatch,
                                    coupling=coupling, tolerance=tolerance, samples=401)
        pump, harmonic = abs(a)**2, abs(b)**2
        return dict(samples=np.column_stack([z,pump,harmonic]).tolist(),
                    drift=float(np.max(abs(pump+harmonic-power))/power))
    if project["kind"] != "pulse":
        raise ValueError("Choose pulse or harmonic propagation.")
    width = _number(value=project["width"], low=1e-3, high=1e4)*1e-12
    beta2, beta3, beta4 = [_number(value=project[f"beta{i}"],low=-1e6,high=1e6)*10.0**(-12*i-3) for i in (2,3,4)]
    gamma = _number(value=project["gamma"], low=-1e6, high=1e6)*1e-3
    if length*(abs(gamma)*power+abs(beta2)/width**2+abs(beta3)/width**3+abs(beta4)/width**4)>100:
        raise ValueError("Reduce the propagation length or increase the pulse width.")
    interval = width/16
    time = np.arange(-256,256)*interval
    pulse = np.sqrt(power)*np.exp(-0.5*(time/width)**2)
    result = propagate_envelope(pulse=pulse,interval=interval,length=length,steps=8,dispersion=beta2,
                                third_order=beta3,fourth_order=beta4,nonlinearity=gamma,
                                tolerance=tolerance,max_trials=2048)
    frequency, start = pulse_spectrum(pulse=pulse,interval=interval)
    _, end = pulse_spectrum(pulse=result,interval=interval)
    output = abs(result)**2
    return dict(samples=np.column_stack([time*1e12,pulse**2,output]).tolist(),
                spectrum=np.column_stack([frequency*1e-12,start,end]).tolist(),
                drift=float(abs(output.sum()/(pulse**2).sum()-1)),
                edge=float(max(output[:16].max(),output[-16:].max())/output.max()))
