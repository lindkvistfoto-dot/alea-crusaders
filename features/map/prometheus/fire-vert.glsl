#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 color;
layout(location=3) in vec4 rest;
layout(location=4) in vec4 param;
out vec3 N,C,P;
out vec4 model,st;
out vec2 uv;
uniform vec4 camera,focus,fire,act,mode;
uniform float life;
vec3 side(){return vec3(-cos(camera.x),sin(camera.x),0.);}
vec3 dir(){return vec3(sin(camera.x)*cos(camera.y),cos(camera.x)*cos(camera.y),sin(camera.y));}
void main(){
    C=color;N=normal;P=position;uv=vec2(0);model=rest;st=param;
    if(color.x<0.){uv=position.xy;gl_Position=vec4(uv,.999,1.);return;}
    vec3 p=P-focus.xyz,R=side(),V=dir();
    uv=vec2(dot(R,p)/camera.w,dot(cross(V,R),p))*2./camera.z;
    gl_Position=vec4(uv,-dot(V,p)*.23,1.);
}
