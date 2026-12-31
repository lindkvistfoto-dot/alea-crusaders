attribute vec4 tangent;
varying vec3 vN, vP, vL;
varying vec4 vT;
varying vec2 vUV;
void main(){
    vP=(modelViewMatrix*vec4(position,1.)).xyz;
    vN=normalMatrix*normal;
    vT=vec4((modelViewMatrix*vec4(tangent.xyz,0.)).xyz,tangent.w);
    vUV=uv;
    vL=position*10000.;
    gl_Position=projectionMatrix*vec4(vP,1.);
}
