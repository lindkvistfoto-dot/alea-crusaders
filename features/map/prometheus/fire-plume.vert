#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 data0;
layout(location=2) in vec3 data1;
layout(location=3) in vec3 data2;
uniform vec4 camera,focus;
out vec3 local,params,meta;
void main(){
 vec3 R=vec3(-cos(camera.x),sin(camera.x),0.);
 vec3 V=vec3(sin(camera.x)*cos(camera.y),cos(camera.x)*cos(camera.y),sin(camera.y)),U=cross(V,R);
 vec3 p=position-focus.xyz;
 gl_Position=vec4(vec2(dot(R,p)/camera.w,dot(U,p))*2./camera.z,-dot(V,p)*.23,1.);
 local=data0;params=data1;meta=data2;
}
