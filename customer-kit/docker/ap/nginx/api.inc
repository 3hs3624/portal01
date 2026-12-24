# 화면이 쓰는 주소를 각 구성요소로 전달합니다. 컨테이너가 바뀌어도 주소를 다시 찾습니다.
resolver 127.0.0.11 valid=10s ipv6=off;
client_max_body_size 128m;
proxy_http_version 1.1;
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $remote_addr;
proxy_set_header X-Forwarded-Proto {{SITE_SCHEME}};
proxy_read_timeout 150s;
proxy_send_timeout 150s;
location /auth/v1/ { set $auth auth:9999; rewrite ^/auth/v1/(.*)$ /$1 break; proxy_pass http://$auth; }
location /rest/v1/ { set $rest rest:3000; rewrite ^/rest/v1/(.*)$ /$1 break; proxy_pass http://$rest; }
location /storage/v1/ { set $storage storage:5000; rewrite ^/storage/v1/(.*)$ /$1 break; proxy_pass http://$storage; }
location /functions/v1/ { set $functions functions:9000; rewrite ^/functions/v1/(.*)$ /$1 break; proxy_pass http://$functions; }
