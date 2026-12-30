// What jsdom has not: a dialog that opens and closes.
if (!('showModal' in HTMLDialogElement.prototype)) {
    Object.assign(HTMLDialogElement.prototype, {
        showModal(this: HTMLDialogElement) {
            this.open = true
        },
        close(this: HTMLDialogElement) {
            this.open = false
        },
    })
}
