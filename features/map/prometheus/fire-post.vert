#version 300 es
precision highp float;
out vec2 uv;
void main(){
    vec2 p=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
    uv=p;gl_Position=vec4(p*2.-1.,0.,1.);
}
