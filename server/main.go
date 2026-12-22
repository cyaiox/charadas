// Command server runs the party games site and its rooms.
package main

import (
	"cmp"
	"log"
	"net/http"
	"os"
	"time"
)

func main() {
	server := newServer(cmp.Or(os.Getenv("PUBLIC_DIR"), "public"))
	go func() {
		for now := range time.Tick(time.Minute) {
			server.sweep(now)
		}
	}()
	address := ":" + cmp.Or(os.Getenv("PORT"), "8080")
	log.Println("listening on", address)
	log.Fatal((&http.Server{Addr: address, Handler: server, ReadHeaderTimeout: 10 * time.Second}).ListenAndServe())
}
