/* The same picture as in site.js, drawn with WebGPU into a canvas that can be brighter than white.
   film-hdr.mp4 keeps the root of the light, so that the dark water stays smooth: white is at .71,
   and what is over it is light that a usual screen has no room for. */
const VERT = `struct V{@builtin(position) at:vec4f,@location(0) uv:vec2f}
@vertex fn vs(@builtin(vertex_index) i:u32)->V{ let p=vec2f(f32((i<<1u)&2u),f32(i&2u)); return V(vec4f(p*2.-1.,0.,1.),vec2f(p.x,1.-p.y)); }`;
const COPY = VERT + `
@group(0) @binding(0) var s:sampler; @group(0) @binding(1) var t:texture_2d<f32>;
@fragment fn fs(v:V)->@location(0) vec4f{ return textureSampleLevel(t,s,v.uv,0.); }`;
const FILM = VERT + `
@group(0) @binding(0) var s:sampler; @group(0) @binding(1) var t:texture_external;
@fragment fn fs(v:V)->@location(0) vec4f{ let c=textureSampleBaseClampToEdge(t,s,v.uv).rgb; return vec4f(c*c*2.,1.); }`;
const MAIN = VERT + `
struct N{ size:array<vec4f,2>, drop:array<vec4f,10>, res:vec2f, pan:vec2f, tall:vec2f, soft:vec2f, dim:vec2f, line:f32, time:f32, light:f32 }
@group(0) @binding(0) var<uniform> n:N; @group(0) @binding(1) var s:sampler;
@group(0) @binding(2) var A:texture_2d<f32>; @group(0) @binding(3) var B:texture_2d<f32>;
fn cover(at:vec2f,z:vec4f,tall:f32)->vec2f{ var uv=at; uv.y/=tall; let r=(n.res.x/(n.res.y*tall))/(z.x/z.y); var k=vec2f(r,1.); if(r>1.){ k=vec2f(1.,1./r); }
  let c=clamp(vec2f(z.z,.5),k*.5,1.-k*.5); return (uv-.5)*k/z.w+c+n.pan*.012; }
fn pick(t:texture_2d<f32>,uv:vec2f,b:f32)->vec3f{
  let d=vec2f(textureDimensions(t)); let lod=max(0.,log2(max(length(dpdx(uv)*d),length(dpdy(uv)*d))));
  if(b<.05){ return textureSampleLevel(t,s,uv,lod).rgb; }
  let p=b*3.2/n.res; var c=textureSampleLevel(t,s,uv,b).rgb*2.;
  c+=textureSampleLevel(t,s,uv+p*vec2f(1.,.6),b).rgb+textureSampleLevel(t,s,uv+p*vec2f(-.6,1.),b).rgb+textureSampleLevel(t,s,uv+p*vec2f(-1.,-.6),b).rgb+textureSampleLevel(t,s,uv+p*vec2f(.6,-1.),b).rgb; return c/6.; }
fn fade(c:vec3f,y:f32,tall:f32)->vec3f{ if(tall>.99){ return c; } return mix(c,vec3f(.02,.031,.043),smoothstep(.62,1.,y/tall)); }
fn hash(p:vec2f)->f32{ return fract(sin(dot(p,vec2f(12.9898,78.233)))*43758.5453); }
@fragment fn fs(v:V)->@location(0) vec4f{
  let uv=v.uv; let asp=vec2f(n.res.x/n.res.y,1.); var off=vec2f(0.); var shine=0.;
  for(var i=0;i<10;i++){ let d=n.drop[i]; if(d.w<=0.||d.z>3.){ continue; }
    let q=(uv-d.xy)*asp; let r=length(q)+1e-4; let front=d.z*.34; let e=(r-front)*13.;
    let ring=exp(-e*e)*exp(-d.z*1.7)*d.w; let w=sin((r-front)*95.)*ring; off+=q/r*w*.011; shine+=w*.05; }
  let live=smoothstep(0.,.06,n.line)*(1.-smoothstep(.94,1.,n.line));
  let wave=(sin(uv.x*7.+n.time*1.25)*.0075+sin(uv.x*17.-n.time*1.9)*.0032+sin(uv.x*41.+n.time*2.7)*.0011)*live;
  let e=uv.y-(n.line+wave)+off.y*2.; let under=max(e,0.);
  let near=exp(-under*9.)*live;
  let bend=vec2f(sin(uv.y*46.-n.time*2.2+uv.x*9.)*.010,-.055*exp(-under*22.)+sin(uv.x*30.+n.time*1.6)*.006)*near;
  let upper=fade(pick(A,cover(uv+off,n.size[0],n.tall.x),n.soft.x)*n.dim.x,uv.y,n.tall.x)*(1.-.35*exp(min(e,0.)*70.)*live);
  let lower=fade(pick(B,cover(uv+off+bend,n.size[1],n.tall.y),n.soft.y)*n.dim.y,uv.y,n.tall.y)+vec3f(.55,.66,.68)*(.05*exp(-under*26.))*live;
  var c=select(lower,upper,e<0.);
  c+=vec3f(.86,.94,.95)*(exp(-abs(e)*560.)*.62+exp(-abs(e)*90.)*.07)*live;
  c+=shine;
  let m=(uv-.5)*vec2f(1.1,1.); c*=1.-.6*dot(m,m);
  c+=(hash(v.at.xy+fract(n.time)*61.)-.5)*.022;
  return vec4f(max(c,vec3f(0.))*n.light,1.);
}`;

export async function start(canvas) {
  // the film is ten-bit HEVC, which not every browser opens
  if (!document.createElement('video').canPlayType('video/mp4; codecs="hvc1.2.4.L150.B0"')) throw Error('film');
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  const device = await adapter.requestDevice(), Q = device.queue;
  const context = canvas.getContext('webgpu'), format = 'rgba16float';
  context.configure({ device, format, colorSpace: 'srgb', toneMapping: { mode: 'extended' } });
  if (context.getConfiguration().toneMapping?.mode !== 'extended') throw Error('tone');
  const pipe = (code, target) => {
    const module = device.createShaderModule({ code });
    return device.createRenderPipelineAsync({ layout: 'auto', vertex: { module }, fragment: { module, targets: [{ format: target }] } });
  };
  const [main, copy, still] = await Promise.all([pipe(MAIN, format), pipe(COPY, 'rgba8unorm'), pipe(FILM, format)]);
  const mirror = device.createSampler({ addressModeU: 'mirror-repeat', addressModeV: 'mirror-repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const edge = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const data = new Float32Array(64), uniform = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT;
  const level = (t, i) => t.createView({ baseMipLevel: i, mipLevelCount: 1 });
  const pass = (enc, view, p, entries) => {
    const r = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] });
    r.setPipeline(p); r.setBindGroup(0, device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: entries.map((resource, binding) => ({ binding, resource })) }));
    r.draw(3); r.end();
  };
  let film = null, moving = false;
  return {
    lost: device.lost,
    texture(source, w, h, mips) {
      const n = mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, id = device.createTexture({ size: [w, h], format: 'rgba8unorm', mipLevelCount: n, usage });
      Q.copyExternalImageToTexture({ source }, { texture: id }, [w, h]);
      const enc = device.createCommandEncoder();
      for (let i = 1; i < n; i++) pass(enc, level(id, i), copy, [edge, level(id, i - 1)]);
      Q.submit([enc.finish()]);
      const t = { id, w, h }; if (!mips) film = t; return t;
    },
    /* the frame the film stands on; the first one takes the poster's place */
    film(video) {
      if (!moving) { const w = video.videoWidth, h = video.videoHeight, old = film.id; Object.assign(film, { w, h, id: device.createTexture({ size: [w, h], format, usage }) }); old.destroy(); moving = true; }
      const enc = device.createCommandEncoder();
      pass(enc, film.id.createView(), still, [edge, device.importExternalTexture({ source: video, colorSpace: 'srgb' })]);
      Q.submit([enc.finish()]);
    },
    draw(n, a, b) {
      data.set(n.size[0], 0); data.set(n.size[1], 4); data.set(n.drops, 8);
      data.set([canvas.width, canvas.height, ...n.pan, ...n.tall, ...n.soft, ...n.dim, n.line, n.time, n.light], 48);
      Q.writeBuffer(uniform, 0, data);
      const enc = device.createCommandEncoder();
      pass(enc, context.getCurrentTexture().createView(), main, [{ buffer: uniform }, mirror, a.id.createView(), b.id.createView()]);
      Q.submit([enc.finish()]);
    },
  };
}
