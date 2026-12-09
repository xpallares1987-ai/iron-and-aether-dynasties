// @ts-nocheck
// zzfx() - the universal web audio sound effects generator - micro edition
// MIT License - Copyright 2019 Frank Force

export const zzfxV = 0.3; // volume
export const zzfxR = 44100; // sample rate

export const zzfxX = new (window.AudioContext || (window as any).webkitAudioContext)();

export const zzfxP = (...t: any[]) => {
    let e = zzfxX.createBufferSource(),
        f = zzfxX.createBuffer(t.length, t[0].length, zzfxR);
    t.map((d, i) => f.getChannelData(i).set(d));
    e.buffer = f;
    e.connect(zzfxX.destination);
    e.start();
    return e;
};

export const zzfxG = (q=1,k=.05,c=220,e=0,t=0,u=.1,r=0,F=1,v=0,z=0,w=0,A=0,l=0,B=0,x=0,A2=0,d=0,y=1,m=0,p=0) => {
    let b = 2 * Math.PI, H = v *= 500 * b / zzfxR / zzfxR, I = (1 - h(F, 1, 0)) * b, J = 0, K = 0, L = 0, O = z *= 500 * b / zzfxR / zzfxR,
        N = c * (1 + 2 * k * Math.random() - k) * b / zzfxR, Z = [], g = 0, E = 0, a = 0, n = 1,
        M = 0, C = 0, S = 0, D = 0, P = 0, Q = 0;
    
    e = zzfxR * e + 9; m *= zzfxR; t *= zzfxR; u *= zzfxR; d *= zzfxR;
    z = zzfxR * z; y *= zzfxR; A *= zzfxR;
    
    let j = 0;
    for (h(x, 1, -1); j < e + m + t + u + d; j++) {
        let f = j < e ? j / e : j < e + m ? 1 - (j - e) / m * (1 - y) : j < e + m + t ? y : j < j - u ? (e + m + t + u - j) / u * y : 0;
        f = d ? f / 2 + (d > j ? 0 : (j - d) / u * f / 2) : f;
        
        N += H += O;
        K += N * Math.exp(-A / zzfxR * j);
        L = j > A2 * zzfxR ? K : K;
        P = (1 + r * Math.random() - r/2) * (1 - (p ? Math.sin(P) : 0));
        
        f = f * zzfxV * q * (j < A ? j / A : 1) * (
            ++S > z * zzfxR ? S = 0 : 1
        ) * (
            Q = ++Q > w * zzfxR ? 0 : Q
        ) * Math.sin(K + P * l) * Math.exp(j * B / zzfxR);

        f = h(f, 1, -1);
        Z[j] = f;
    }
    return Z;
    function h(a: number, b: number, c: number) { return Math.max(Math.min(a, b), c); }
};

export const zzfx = (...parameters: any[]) => zzfxP(zzfxG(...parameters));

